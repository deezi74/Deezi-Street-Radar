package com.deezi.streetradar.core

import org.json.JSONArray
import java.util.Locale

/** Address and place search (Nominatim) and nearby places (Overpass), like the web app's search and chips. */
object Places {
    enum class Category(val title: String, val query: String) {
        GAS("Gas stations", "nwr[\"amenity\"=\"fuel\"]"),
        FOOD("Restaurants", "nwr[\"amenity\"~\"^(restaurant|fast_food)$\"][\"name\"]"),
        COFFEE("Coffee", "nwr[\"amenity\"=\"cafe\"][\"name\"];nwr[\"shop\"=\"coffee\"][\"name\"]"),
        HOTEL("Hotels", "nwr[\"tourism\"~\"^(hotel|motel|guest_house)$\"][\"name\"]"),
        POLICE("Police stations", "nwr[\"amenity\"=\"police\"]")
    }

    fun search(text: String, lat: Double?, lon: Double?): List<Place> {
        var url = "https://nominatim.openstreetmap.org/search?format=json&addressdetails=0&limit=10&countrycodes=us&q=" + Http.enc(text)
        if (lat != null && lon != null) {
            // prefer results near the car without ruling out far ones
            url += String.format(Locale.US, "&viewbox=%.4f,%.4f,%.4f,%.4f", lon - 0.6, lat + 0.5, lon + 0.6, lat - 0.5)
        }
        val a = JSONArray(Http.get(url))
        val out = ArrayList<Place>()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            val full = o.optString("display_name")
            val parts = full.split(", ")
            val name = o.optString("name").ifBlank { parts.firstOrNull() ?: text }
            val addr = parts.drop(1).take(3).joinToString(", ")
            val p = Place(name, addr, o.getString("lat").toDouble(), o.getString("lon").toDouble())
            if (lat != null && lon != null) p.meters = Geo.dist(lat, lon, p.lat, p.lon)
            out.add(p)
        }
        return out
    }

    fun nearby(cat: Category, lat: Double, lon: Double): List<Place> {
        val out = ArrayList<Place>()
        for (r in intArrayOf(5000, 15000)) {
            val inner = cat.query.split(";").joinToString("") { "$it(around:$r,${f(lat)},${f(lon)});" }
            val j = Spots.overpass("[out:json][timeout:25];($inner);out center tags 60;")
            val els = j.optJSONArray("elements") ?: JSONArray()
            for (i in 0 until els.length()) {
                val el = els.getJSONObject(i)
                val t = el.optJSONObject("tags") ?: continue
                val plat = if (el.has("lat")) el.getDouble("lat") else el.optJSONObject("center")?.optDouble("lat") ?: continue
                val plon = if (el.has("lon")) el.getDouble("lon") else el.optJSONObject("center")?.optDouble("lon") ?: continue
                val name = t.optString("name").ifBlank { t.optString("brand").ifBlank { cat.title.removeSuffix("s") } }
                val addr = listOf(t.optString("addr:housenumber"), t.optString("addr:street")).filter { it.isNotBlank() }.joinToString(" ")
                out.add(Place(name, addr, plat, plon, Geo.dist(lat, lon, plat, plon)))
            }
            if (out.size >= 3) break
            out.clear()
        }
        return out.sortedBy { it.meters }.take(12)
    }

    private fun f(d: Double) = String.format(Locale.US, "%.5f", d)
}
