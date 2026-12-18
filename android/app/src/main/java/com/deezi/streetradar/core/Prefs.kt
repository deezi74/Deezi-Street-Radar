package com.deezi.streetradar.core

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Small settings store shared by the phone and the car screens. */
object Prefs {
    private lateinit var sp: SharedPreferences
    lateinit var app: Context
        private set

    fun init(ctx: Context) {
        app = ctx.applicationContext
        sp = app.getSharedPreferences("street_radar", Context.MODE_PRIVATE)
    }

    var theme: String
        get() = sp.getString("theme", "night") ?: "night"
        set(v) = sp.edit().putString("theme", v).apply()
    var satellite: Boolean
        get() = sp.getBoolean("sat", false)
        set(v) = sp.edit().putBoolean("sat", v).apply()
    var voice: Boolean
        get() = sp.getBoolean("voice", true)
        set(v) = sp.edit().putBoolean("voice", v).apply()
    var threeD: Boolean
        get() = sp.getBoolean("threeD", true)
        set(v) = sp.edit().putBoolean("threeD", v).apply()
    var showOther: Boolean
        get() = sp.getBoolean("showOther", false)
        set(v) = sp.edit().putBoolean("showOther", v).apply()
    /** Compatibility drawing for car screens that show a blank map. */
    var textureMode: Boolean
        get() = sp.getBoolean("textureMode", false)
        set(v) = sp.edit().putBoolean("textureMode", v).apply()

    fun getString(k: String): String? = sp.getString(k, null)
    fun putString(k: String, v: String?) = sp.edit().putString(k, v).apply()

    /** Last places driven to, newest first. */
    fun recents(): List<Place> {
        val out = ArrayList<Place>()
        try {
            val a = JSONArray(sp.getString("recents", "[]"))
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i)
                out.add(Place(o.getString("name"), o.optString("addr"), o.getDouble("lat"), o.getDouble("lon")))
            }
        } catch (_: Exception) {}
        return out
    }

    fun addRecent(p: Place) {
        val list = recents().filter { Geo.dist(it.lat, it.lon, p.lat, p.lon) > 60 }.toMutableList()
        list.add(0, p)
        val a = JSONArray()
        list.take(12).forEach {
            a.put(JSONObject().put("name", it.name).put("addr", it.address).put("lat", it.lat).put("lon", it.lon))
        }
        sp.edit().putString("recents", a.toString()).apply()
    }
}

data class Place(val name: String, val address: String, val lat: Double, val lon: Double, var meters: Double = 0.0)
