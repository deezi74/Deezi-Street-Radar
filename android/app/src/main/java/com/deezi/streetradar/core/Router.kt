package com.deezi.streetradar.core

import org.json.JSONObject
import java.util.Locale

class RouteStep(
    val type: String, val modifier: String, val exit: Int, val name: String,
    val at: Double, val lat: Double, val lon: Double
)

class Route(
    val lats: DoubleArray, val lons: DoubleArray, val cum: DoubleArray,
    val steps: List<RouteStep>, val total: Double, val duration: Double
)

/** Routes from OSRM on the FOSSGIS server (OSRM demo server as backup), same as js/route.js. */
object Router {
    private val SERVERS = listOf(
        "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
        "https://router.project-osrm.org/route/v1/driving/"
    )
    private var lastReq = 0L

    @Synchronized
    fun request(fromLat: Double, fromLon: Double, toLat: Double, toLon: Double): Route {
        val wait = lastReq + 1100 - System.currentTimeMillis() // one request a second at most
        if (wait > 0) Thread.sleep(wait)
        lastReq = System.currentTimeMillis()
        val path = String.format(Locale.US, "%.6f,%.6f;%.6f,%.6f", fromLon, fromLat, toLon, toLat) +
            "?overview=full&geometries=geojson&steps=true&alternatives=false"
        var last: Exception? = null
        for (s in SERVERS) {
            try {
                val j = JSONObject(Http.get(s + path, 15000))
                if (j.optString("code") != "Ok") {
                    if (j.optString("code") == "NoRoute") throw IllegalStateException("No route found")
                    throw RuntimeException(j.optString("message", "No route"))
                }
                return build(j.getJSONArray("routes").getJSONObject(0))
            } catch (e: IllegalStateException) {
                throw e
            } catch (e: Exception) { last = e }
        }
        throw last ?: RuntimeException("Routing server did not answer")
    }

    private fun build(r: JSONObject): Route {
        val c = r.getJSONObject("geometry").getJSONArray("coordinates")
        val n = c.length()
        val lats = DoubleArray(n); val lons = DoubleArray(n); val cum = DoubleArray(n)
        for (i in 0 until n) {
            val p = c.getJSONArray(i)
            lons[i] = p.getDouble(0); lats[i] = p.getDouble(1)
            if (i > 0) cum[i] = cum[i - 1] + Geo.dist(lats[i - 1], lons[i - 1], lats[i], lons[i])
        }
        val steps = ArrayList<RouteStep>()
        var seg = 0
        val legs = r.optJSONArray("legs")
        if (legs != null) for (li in 0 until legs.length()) {
            val ss = legs.getJSONObject(li).optJSONArray("steps") ?: continue
            for (si in 0 until ss.length()) {
                val s = ss.getJSONObject(si)
                val m = s.getJSONObject("maneuver")
                val loc = m.getJSONArray("location")
                val lon = loc.getDouble(0); val lat = loc.getDouble(1)
                var q = Nav.locate(lats, lons, cum, lat, lon, seg, seg + 400)
                if (q[0] > 30) q = Nav.locate(lats, lons, cum, lat, lon, 0, n)
                seg = q[1].toInt()
                val name = s.optString("name").ifBlank { s.optString("ref") }
                val st = RouteStep(m.optString("type"), m.optString("modifier", "straight"), m.optInt("exit", 0), name, q[3], lat, lon)
                if (important(st)) steps.add(st)
            }
        }
        val total = if (n > 0 && cum[n - 1] > 0) cum[n - 1] else r.optDouble("distance", 0.0)
        return Route(lats, lons, cum, steps, total, r.optDouble("duration", 0.0))
    }

    private val TURNY = Regex("left|right|uturn")
    private fun important(s: RouteStep): Boolean {
        if (s.type == "depart" || s.type == "notification" || s.type == "exit roundabout" || s.type == "exit rotary") return false
        if (s.type == "new name" || s.type == "continue") return TURNY.containsMatchIn(s.modifier)
        return true
    }

    private val MOD = mapOf(
        "left" to "turn left", "right" to "turn right", "slight left" to "bear left", "slight right" to "bear right",
        "sharp left" to "turn sharp left", "sharp right" to "turn sharp right", "uturn" to "make a U-turn", "straight" to "continue straight"
    )

    private fun ord(n: Int) = n.toString() + when {
        n % 10 == 1 && n % 100 != 11 -> "st"; n % 10 == 2 && n % 100 != 12 -> "nd"; n % 10 == 3 && n % 100 != 13 -> "rd"; else -> "th"
    }

    /** Turn text, same wording as the web app. */
    fun instruction(s: RouteStep, destName: String): String {
        val m = s.modifier
        val onto = if (s.name.isNotBlank()) " onto " + s.name else ""
        val side = if (m.contains("left")) " on the left" else if (m.contains("right")) " on the right" else ""
        val t = when (s.type) {
            "arrive" -> "arrive at $destName"
            "merge" -> "merge" + (if (m.contains("left") || m.contains("right")) " " + m.replace("slight ", "") else "") + onto
            "on ramp" -> "take the ramp$side$onto"
            "off ramp" -> "take the exit$side$onto"
            "fork" -> "keep " + (if (m.contains("left")) "left" else if (m.contains("right")) "right" else "straight") + onto
            "end of road" -> "at the end of the road, " + (MOD[m] ?: "turn") + onto
            "roundabout", "rotary", "roundabout turn" -> "at the roundabout, take the " + (if (s.exit > 0) ord(s.exit) + " exit" else "exit") + onto
            else -> (MOD[m] ?: "continue") + onto
        }
        return t.replaceFirstChar { it.uppercase() }
    }
}
