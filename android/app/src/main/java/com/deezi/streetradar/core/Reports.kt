package com.deezi.streetradar.core

import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.floor

/** The kinds of driver reports, with the same colors, lifetimes and words as js/reports.js. */
enum class ReportType(val id: String, val label: String, val color: Int, val ttlMs: Long, val say: String) {
    POLICE("police", "Police", 0xFFFF2D3D.toInt(), 60 * 60_000L, "Police reported"),
    ACCIDENT("accident", "Accident", 0xFFFF6A00.toInt(), 90 * 60_000L, "Accident reported"),
    CAMERA("camera", "Camera", 0xFFFFB400.toInt(), 30 * 24 * 60 * 60_000L, "Camera reported"),
    ROADWORK("roadwork", "Road work", 0xFFFFD400.toInt(), 7 * 24 * 60 * 60_000L, "Road work"),
    HAZARD("hazard", "Hazard", 0xFFFF3DF2.toInt(), 2 * 60 * 60_000L, "Hazard reported");

    val icon: String get() = "sr-rep-$id"

    companion object { fun of(id: String?) = values().firstOrNull { it.id == id } }
}

data class Report(
    val id: String, val type: ReportType, val lat: Double, val lon: Double,
    val at: Long, val expiresAt: Long, val notThere: Int, val mine: Boolean
) {
    val alive: Boolean get() = expiresAt > System.currentTimeMillis() && notThere < 2
}

/**
 * Shared driver reports, the same ones the website shows: Cloud Firestore project deezi-street-radar,
 * collection "reports", read by the 9 map cells around the car and written through the REST API
 * (no Firebase SDK). firestore.rules in the repo decides what may be written.
 */
object Reports {
    // Firebase web settings from js/config.js. A Firebase web API key is not a secret; the rules protect the data.
    private const val API_KEY = "AIzaSyCfjr_zJ_KSo5GOh0-yhJtb_Q1OHnRlvu8"
    private const val PROJECT = "deezi-street-radar"
    private const val BASE = "https://firestore.googleapis.com/v1/projects/$PROJECT/databases/(default)/documents"

    @Volatile var list: List<Report> = emptyList(); private set
    @Volatile var lastError: String? = null; private set
    private var local: List<Report> = emptyList()   // ours that could not be shared yet
    private var lastPull = 0L
    private var pulling = false
    private val rnd = SecureRandom()

    fun cellOf(lat: Double, lon: Double) = "${floor(lon * 10).toInt()}_${floor(lat * 10).toInt()}"

    private fun iso(ms: Long): String {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        return f.format(Date(ms))
    }

    private fun parseTime(s: String?): Long {
        if (s.isNullOrBlank()) return 0
        return try { java.time.Instant.parse(s).toEpochMilli() } catch (_: Exception) { 0 }
    }

    private fun mine(): MutableSet<String> = (Prefs.getString("myreports") ?: "").split(",").filter { it.isNotBlank() }.toMutableSet()
    private fun markMine(id: String) { val m = mine(); m.add(id); Prefs.putString("myreports", m.toList().takeLast(200).joinToString(",")) }

    private fun num(v: JSONObject?): Double = when {
        v == null -> 0.0
        v.has("doubleValue") -> v.optDouble("doubleValue", 0.0)
        v.has("integerValue") -> v.optString("integerValue", "0").toDoubleOrNull() ?: 0.0
        else -> 0.0
    }

    /** Reads the reports around the car. At most every 45 seconds, like the website. Runs on Drive.bg. */
    fun pull(lat: Double, lon: Double, force: Boolean = false) {
        if (pulling || (!force && System.currentTimeMillis() - lastPull < 45_000)) return
        pulling = true; lastPull = System.currentTimeMillis()
        Drive.bg.execute {
            try {
                val cx = floor(lon * 10).toInt(); val cy = floor(lat * 10).toInt()
                val cells = JSONArray()
                for (dx in -1..1) for (dy in -1..1) cells.put(JSONObject().put("stringValue", "${cx + dx}_${cy + dy}"))
                val q = JSONObject().put("structuredQuery", JSONObject()
                    .put("from", JSONArray().put(JSONObject().put("collectionId", "reports")))
                    .put("where", JSONObject().put("fieldFilter", JSONObject()
                        .put("field", JSONObject().put("fieldPath", "cell"))
                        .put("op", "IN")
                        .put("value", JSONObject().put("arrayValue", JSONObject().put("values", cells)))))
                    .put("limit", 800))
                val rows = JSONArray(Http.postJson("$BASE:runQuery?key=$API_KEY", q.toString()))
                val m = mine()
                val out = ArrayList<Report>()
                for (i in 0 until rows.length()) {
                    val d = rows.getJSONObject(i).optJSONObject("document") ?: continue
                    val f = d.optJSONObject("fields") ?: continue
                    val type = ReportType.of(f.optJSONObject("type")?.optString("stringValue")) ?: continue
                    val id = d.getString("name").substringAfterLast('/')
                    val r = Report(id, type, num(f.optJSONObject("lat")), num(f.optJSONObject("lon")),
                        parseTime(f.optJSONObject("createdAt")?.optString("timestampValue")).takeIf { it > 0 } ?: System.currentTimeMillis(),
                        parseTime(f.optJSONObject("expiresAt")?.optString("timestampValue")),
                        num(f.optJSONObject("notThere")).toInt(), m.contains(id))
                    if (r.alive) out.add(r)
                }
                Drive.main.post {
                    local = local.filter { l -> l.alive && out.none { it.id == l.id } }
                    list = out + local
                    lastError = null
                    Drive.notifyUi()
                }
            } catch (e: Exception) {
                Drive.main.post { lastError = e.message ?: "Reports did not load"; Drive.notifyUi() }
            } finally { pulling = false }
        }
    }

    /** Adds a report at the car's position and shares it. onDone(true) when every driver can see it. */
    fun add(type: ReportType, lat: Double, lon: Double, onDone: (Boolean) -> Unit) {
        val b = ByteArray(10); rnd.nextBytes(b)
        val id = b.joinToString("") { "%02x".format(it) }
        val now = System.currentTimeMillis()
        val r = Report(id, type, lat, lon, now, now + type.ttlMs, 0, true)
        markMine(id)
        local = local + r
        list = list + r
        Drive.notifyUi()
        Drive.bg.execute {
            val ok = try {
                val fields = JSONObject()
                    .put("type", JSONObject().put("stringValue", type.id))
                    .put("lat", JSONObject().put("doubleValue", lat))
                    .put("lon", JSONObject().put("doubleValue", lon))
                    .put("cell", JSONObject().put("stringValue", cellOf(lat, lon)))
                    .put("expiresAt", JSONObject().put("timestampValue", iso(r.expiresAt)))
                    .put("notThere", JSONObject().put("integerValue", "0"))
                val write = JSONObject()
                    .put("update", JSONObject().put("name", "projects/$PROJECT/databases/(default)/documents/reports/$id").put("fields", fields))
                    .put("currentDocument", JSONObject().put("exists", false))
                    .put("updateTransforms", JSONArray().put(JSONObject().put("fieldPath", "createdAt").put("setToServerValue", "REQUEST_TIME")))
                Http.postJson("$BASE:commit?key=$API_KEY", JSONObject().put("writes", JSONArray().put(write)).toString())
                true
            } catch (_: Exception) { false }
            Drive.main.post { if (ok) lastPull = 0; onDone(ok) }
        }
    }

    /** One "not there" vote; two votes hide a report for everyone (same as the website). */
    fun notThere(id: String) {
        local = local.filter { it.id != id }
        list = list.filter { it.id != id }
        Drive.notifyUi()
        Drive.bg.execute {
            try {
                val t = JSONObject().put("transform", JSONObject()
                    .put("document", "projects/$PROJECT/databases/(default)/documents/reports/$id")
                    .put("fieldTransforms", JSONArray().put(JSONObject().put("fieldPath", "notThere")
                        .put("increment", JSONObject().put("integerValue", "1")))))
                Http.postJson("$BASE:commit?key=$API_KEY", JSONObject().put("writes", JSONArray().put(t)).toString())
            } catch (_: Exception) {}
        }
    }

    fun alive(): List<Report> = list.filter { it.alive }

    fun toGeoJson(): String {
        val f = JSONArray()
        for (r in alive()) {
            f.put(JSONObject().put("type", "Feature")
                .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(r.lon).put(r.lat)))
                .put("properties", JSONObject().put("icon", r.type.icon)))
        }
        return JSONObject().put("type", "FeatureCollection").put("features", f).toString()
    }
}
