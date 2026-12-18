package com.deezi.streetradar.core

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** The kinds of fixed spots, matching js/spots.js in the web app. */
enum class Kind(val label: String, val say: String?, val color: Int, val alert: Boolean, val cam: Boolean, val other: Boolean) {
    POLICE("Police station", null, 0xFF2F7BFF.toInt(), false, false, false),
    SPEED("Speed camera", "Speed camera", 0xFFFFB400.toInt(), true, true, false),
    REDLIGHT("Red-light camera", "Red light camera", 0xFFFF2D3D.toInt(), true, true, false),
    ALPR("Plate reader camera", "Plate reader camera", 0xFFB04DFF.toInt(), true, true, false),
    TRAFFIC("Traffic camera", null, 0xFF1FBF6A.toInt(), false, true, true),
    CCTV("Camera", null, 0xFF7D8794.toInt(), false, false, true);

    val icon: String get() = "sr-" + name.lowercase()
}

data class Spot(val id: String, val kind: Kind, val lat: Double, val lon: Double, val name: String)

/**
 * Police stations and cameras people have mapped in OpenStreetMap, loaded from the Overpass API
 * (same query, sorting and Mississippi rules as the web app). These are fixed spots, not live police.
 */
object Spots {
    private val ENDPOINTS = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
    )

    // Checked police stations for the Mississippi Coast (js/verified.js, from each agency's website, Dec 11, 2026).
    private val AREA = doubleArrayOf(30.13, -89.73, 30.73, -89.18)
    private val VERIFIED = listOf(
        arrayOf("bslpd", "Bay St. Louis Police Department", "547 Main Street, Bay St. Louis, Mississippi 39520"),
        arrayOf("hcso", "Hancock County Sheriff's Office", "8450 Highway 90, Bay St. Louis, Mississippi 39520"),
        arrayOf("wpd", "Waveland Police Department", "1602 McLaurin Street, Waveland, Mississippi 39576"),
        arrayOf("pcpd", "Pass Christian Police Department", "525 Espy Avenue, Pass Christian, Mississippi 39571")
    )
    // Mississippi bans speed and red-light cameras (Miss. Code 17-25-19), so mapped ones inside the state are left out.
    private val MS = arrayOf(
        doubleArrayOf(35.0, -90.31), doubleArrayOf(35.0, -88.2), doubleArrayOf(34.0, -88.13), doubleArrayOf(33.0, -88.3),
        doubleArrayOf(32.0, -88.45), doubleArrayOf(31.0, -88.43), doubleArrayOf(30.37, -88.4), doubleArrayOf(30.2, -89.0),
        doubleArrayOf(30.16, -89.55), doubleArrayOf(30.5, -89.68), doubleArrayOf(31.0, -89.74), doubleArrayOf(31.0, -91.64),
        doubleArrayOf(31.6, -91.5), doubleArrayOf(32.0, -91.2), doubleArrayOf(32.5, -91.05), doubleArrayOf(33.0, -91.15),
        doubleArrayOf(33.5, -91.2), doubleArrayOf(34.0, -90.9), doubleArrayOf(34.5, -90.6), doubleArrayOf(35.0, -90.31)
    )

    fun classify(t: JSONObject): Kind? {
        val st = t.optString("surveillance:type").lowercase()
        val enf = t.optString("enforcement").lowercase()
        val who = listOf("manufacturer", "brand", "operator", "name").joinToString(" ") { t.optString(it) }
        if (t.optString("amenity") == "police") return Kind.POLICE
        if (t.optString("highway") == "speed_camera" || enf == "maxspeed" || enf == "average_speed") return Kind.SPEED
        if (enf == "traffic_signals" || t.optString("red_light_camera") == "yes") return Kind.REDLIGHT
        if (st == "alpr" || st == "anpr" || Regex("flock|alpr|license plate|licence plate", RegexOption.IGNORE_CASE).containsMatchIn(who)) return Kind.ALPR
        if (t.optString("man_made") == "surveillance" &&
            (t.optString("surveillance") == "traffic" || t.optString("surveillance:zone").contains("traffic", true))) return Kind.TRAFFIC
        if (t.optString("man_made") == "surveillance") return Kind.CCTV
        return null
    }

    fun overpass(q: String, timeoutMs: Int = 40000): JSONObject {
        var last: Exception? = null
        for (e in ENDPOINTS) {
            try { return JSONObject(Http.postForm(e, mapOf("data" to q), timeoutMs)) } catch (x: Exception) { last = x }
        }
        throw last ?: RuntimeException("Overpass did not answer")
    }

    /** Loads spots in a box (south, west, north, east). */
    fun load(s: Double, w: Double, n: Double, e: Double): List<Spot> {
        val bb = "($s,$w,$n,$e)"
        val q = "[out:json][timeout:25];(nwr[\"amenity\"=\"police\"]$bb;node[\"highway\"=\"speed_camera\"]$bb;" +
            "node[\"man_made\"=\"surveillance\"]$bb;relation[\"type\"=\"enforcement\"]$bb;);out center tags;"
        val j = overpass(q)
        val raw = ArrayList<Spot>()
        val els = j.optJSONArray("elements") ?: JSONArray()
        for (i in 0 until els.length()) {
            val el = els.getJSONObject(i)
            val tags = el.optJSONObject("tags") ?: continue
            val kind = classify(tags) ?: continue
            val lat = if (el.has("lat")) el.getDouble("lat") else el.optJSONObject("center")?.optDouble("lat") ?: continue
            val lon = if (el.has("lon")) el.getDouble("lon") else el.optJSONObject("center")?.optDouble("lon") ?: continue
            val name = listOf("name", "operator", "brand", "manufacturer").map { tags.optString(it) }.firstOrNull { it.isNotBlank() } ?: kind.label
            raw.add(Spot(el.optString("type") + "/" + el.optLong("id"), kind, lat, lon, name.take(80)))
        }
        return filter(raw)
    }

    private fun inArea(lat: Double, lon: Double) = lat >= AREA[0] && lat <= AREA[2] && lon >= AREA[1] && lon <= AREA[3]

    private fun filter(raw: List<Spot>): List<Spot> {
        val checked = verified()
        val out = ArrayList<Spot>()
        for (s in raw) {
            if (s.kind == Kind.POLICE && checked.isNotEmpty() && inArea(s.lat, s.lon)) continue
            if ((s.kind == Kind.SPEED || s.kind == Kind.REDLIGHT) && Geo.inPoly(s.lat, s.lon, MS)) continue
            out.add(s)
        }
        out.addAll(checked)
        return out
    }

    /** Checked Coast police stations, placed with OpenStreetMap's Nominatim once and then saved on the phone. */
    @Synchronized
    fun verified(): List<Spot> {
        val out = ArrayList<Spot>()
        for (v in VERIFIED) {
            val key = "verified:" + v[0]
            var pos = Prefs.getString(key)
            if (pos == null) {
                try {
                    Thread.sleep(1100) // Nominatim: one request a second at most
                    val a = JSONArray(Http.get("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + Http.enc(v[2])))
                    if (a.length() > 0) {
                        pos = a.getJSONObject(0).getString("lat") + "," + a.getJSONObject(0).getString("lon")
                        Prefs.putString(key, pos)
                    }
                } catch (_: Exception) {}
            }
            if (pos != null) {
                val p = pos.split(",")
                out.add(Spot("v-" + v[0], Kind.POLICE, p[0].toDouble(), p[1].toDouble(), v[1]))
            }
        }
        return out
    }

    /** Posted speed limit of the nearest mapped road, in mph, or null. */
    fun speedLimit(lat: Double, lon: Double): Int? {
        val q = "[out:json][timeout:10];way(around:25,${String.format(Locale.US, "%.5f", lat)},${String.format(Locale.US, "%.5f", lon)})[\"highway\"][\"maxspeed\"];out tags 3;"
        return try {
            val j = JSONObject(Http.postForm(ENDPOINTS[0], mapOf("data" to q), 12000))
            val el = j.optJSONArray("elements")?.optJSONObject(0) ?: return null
            val ms = el.getJSONObject("tags").optString("maxspeed")
            val v = Regex("(\\d+)").find(ms)?.value?.toInt() ?: return null
            if (ms.contains("mph", true)) v else Math.round(v / 1.609).toInt()
        } catch (_: Exception) { null }
    }

    fun toGeoJson(list: List<Spot>, showOther: Boolean): String {
        val f = JSONArray()
        for (s in list) {
            if (s.kind.other && !showOther) continue
            f.put(JSONObject()
                .put("type", "Feature")
                .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(s.lon).put(s.lat)))
                .put("properties", JSONObject().put("icon", s.kind.icon).put("name", s.name)))
        }
        return JSONObject().put("type", "FeatureCollection").put("features", f).toString()
    }
}
