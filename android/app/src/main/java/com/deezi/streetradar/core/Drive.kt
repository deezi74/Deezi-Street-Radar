package com.deezi.streetradar.core

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

/** What is ahead of the car right now: a mapped spot or a driver report. */
data class Ahead(val id: String, val label: String, val say: String, val color: Int, val meters: Double) {
    constructor(spot: Spot, meters: Double) : this(spot.id, spot.kind.label, spot.kind.say ?: spot.kind.label, spot.kind.color, meters)
    constructor(r: Report, meters: Double) : this("rep-" + r.id, r.type.label + " reported", r.type.say, r.type.color, meters)
}

/**
 * The shared driving state: GPS position and heading, spots around the car, the road's speed limit
 * and the camera-ahead alert. The car screen and map read from here.
 */
object Drive {
    val bg = Executors.newFixedThreadPool(2)
    val main = Handler(Looper.getMainLooper())
    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    var loc: Location? = null; private set
    var heading = 0.0; private set
    var spots: List<Spot> = emptyList(); private set
    var spotsNote: String? = null; private set
    var limitMph: Int? = null; private set
    var ahead: Ahead? = null; private set

    private var lm: LocationManager? = null
    private var running = 0
    private var spotsLat = 0.0; private var spotsLon = 0.0; private var spotsAt = 0L; private var spotsBusy = false
    private var limitLat = 0.0; private var limitLon = 0.0; private var limitAt = 0L; private var limitBusy = false
    private val warned = HashMap<String, Long>()
    private var lastNotify = 0L

    fun addListener(f: () -> Unit) { listeners.add(f) }
    fun removeListener(f: () -> Unit) { listeners.remove(f) }

    fun notifyUi() {
        if (Looper.myLooper() != Looper.getMainLooper()) { main.post { notifyUi() }; return }
        lastNotify = System.currentTimeMillis()
        listeners.forEach { try { it() } catch (_: Exception) {} }
    }

    fun hasLocationPermission(ctx: Context) =
        ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private val gpsListener = LocationListener { onLocation(it) }
    private val netListener = LocationListener { l -> if (loc == null || System.currentTimeMillis() - (loc?.time ?: 0) > 10000) onLocation(l) }

    /** Starts GPS. Safe to call more than once; each start needs a stop. */
    @SuppressLint("MissingPermission")
    fun start(ctx: Context) {
        running++
        if (running > 1 && lm != null) return
        Voice.init(ctx)
        loadCache()
        if (!hasLocationPermission(ctx)) return
        val m = ctx.getSystemService(LocationManager::class.java) ?: return
        lm = m
        try {
            for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
                val l = m.getLastKnownLocation(p)
                if (l != null && (loc == null || l.time > loc!!.time)) loc = l
            }
            if (m.isProviderEnabled(LocationManager.GPS_PROVIDER))
                m.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, gpsListener, Looper.getMainLooper())
            if (m.isProviderEnabled(LocationManager.NETWORK_PROVIDER))
                m.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 5000L, 0f, netListener, Looper.getMainLooper())
        } catch (_: Exception) {}
        loc?.let { onLocation(it) }
    }

    /** Called again after the driver allows location. */
    fun restart(ctx: Context) {
        val n = running
        lm?.let { it.removeUpdates(gpsListener); it.removeUpdates(netListener) }
        lm = null; running = 0
        start(ctx); running = maxOf(1, n)
    }

    fun stop() {
        running = maxOf(0, running - 1)
        if (running > 0) return
        lm?.let { it.removeUpdates(gpsListener); it.removeUpdates(netListener) }
        lm = null
    }

    private fun onLocation(l: Location) {
        val prev = loc
        loc = l
        if (l.hasBearing() && l.hasSpeed() && l.speed > 1.5f) heading = l.bearing.toDouble()
        else if (prev != null && Geo.dist(prev.latitude, prev.longitude, l.latitude, l.longitude) > 8)
            heading = Geo.bearing(prev.latitude, prev.longitude, l.latitude, l.longitude)
        Nav.onFix(l.latitude, l.longitude)
        maybeLoadSpots(l)
        maybeLoadLimit(l)
        Reports.pull(l.latitude, l.longitude)
        checkAhead(l)
        notifyUi()
    }

    val speedMph: Int? get() = loc?.takeIf { it.hasSpeed() }?.let { Math.round(it.speed * 2.23694f) }

    // ---------- spots ----------
    private fun maybeLoadSpots(l: Location, force: Boolean = false) {
        if (spotsBusy) return
        val moved = Geo.dist(spotsLat, spotsLon, l.latitude, l.longitude)
        if (!force && spots.isNotEmpty() && moved < 5000 && System.currentTimeMillis() - spotsAt < 30 * 60_000) return
        if (!force && System.currentTimeMillis() - spotsAt < 60_000 && moved < 5000) return // failed recently
        spotsBusy = true; spotsAt = System.currentTimeMillis()
        val lat = l.latitude; val lon = l.longitude
        bg.execute {
            try {
                val list = Spots.load(lat - 0.11, lon - 0.13, lat + 0.11, lon + 0.13)
                main.post {
                    spots = merge(list, lat, lon); spotsLat = lat; spotsLon = lon; spotsNote = null
                    saveCache(); Nav.matchSpots(); notifyUi()
                }
            } catch (e: Exception) {
                main.post { spotsNote = "Cameras could not load (no signal?)"; notifyUi() }
            } finally { spotsBusy = false }
        }
    }

    /** Keeps spots from the last area too, so a route's cameras stay when the car moves on. */
    private fun merge(fresh: List<Spot>, lat: Double, lon: Double): List<Spot> {
        val byId = LinkedHashMap<String, Spot>()
        spots.filter { Geo.dist(lat, lon, it.lat, it.lon) < 60_000 }.forEach { byId[it.id] = it }
        fresh.forEach { byId[it.id] = it }
        return byId.values.toList()
    }

    /** Loads cameras along the whole route, in boxes of about 20 km. */
    fun loadAlongRoute(r: Route) {
        val boxes = ArrayList<DoubleArray>()
        var i = 0
        while (i < r.lats.size) {
            var s = 90.0; var w = 180.0; var n = -90.0; var e = -180.0
            val start = r.cum[i]
            while (i < r.lats.size && r.cum[i] - start < 20_000) {
                s = minOf(s, r.lats[i]); n = maxOf(n, r.lats[i]); w = minOf(w, r.lons[i]); e = maxOf(e, r.lons[i]); i++
            }
            boxes.add(doubleArrayOf(s - 0.01, w - 0.01, n + 0.01, e + 0.01))
        }
        if (boxes.size > 25) return // very long trip: the area around the car keeps loading as you go
        bg.execute {
            val got = ArrayList<Spot>()
            for (b in boxes) { try { got.addAll(Spots.load(b[0], b[1], b[2], b[3])) } catch (_: Exception) {} }
            if (got.isEmpty()) return@execute
            main.post {
                val byId = LinkedHashMap<String, Spot>()
                spots.forEach { byId[it.id] = it }; got.forEach { byId[it.id] = it }
                spots = byId.values.toList(); Nav.matchSpots(); notifyUi()
            }
        }
    }

    private fun cacheFile() = File(Prefs.app.filesDir, "spots-cache.json")

    private fun saveCache() {
        try {
            val a = JSONArray()
            spots.forEach { a.put(JSONObject().put("id", it.id).put("k", it.kind.name).put("lat", it.lat).put("lon", it.lon).put("n", it.name)) }
            cacheFile().writeText(JSONObject().put("lat", spotsLat).put("lon", spotsLon).put("at", spotsAt).put("spots", a).toString())
        } catch (_: Exception) {}
    }

    private fun loadCache() {
        if (spots.isNotEmpty()) return
        try {
            val j = JSONObject(cacheFile().readText())
            val a = j.getJSONArray("spots")
            val out = ArrayList<Spot>()
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i)
                out.add(Spot(o.getString("id"), Kind.valueOf(o.getString("k")), o.getDouble("lat"), o.getDouble("lon"), o.getString("n")))
            }
            spots = out; spotsLat = j.getDouble("lat"); spotsLon = j.getDouble("lon")
            spotsAt = minOf(j.getLong("at"), System.currentTimeMillis() - 29 * 60_000) // refresh soon
        } catch (_: Exception) {}
    }

    // ---------- speed limit ----------
    private fun maybeLoadLimit(l: Location) {
        if (limitBusy) return
        val moved = Geo.dist(limitLat, limitLon, l.latitude, l.longitude)
        if (moved < 150 || System.currentTimeMillis() - limitAt < 15_000) return
        limitBusy = true; limitAt = System.currentTimeMillis()
        val lat = l.latitude; val lon = l.longitude
        bg.execute {
            val v = Spots.speedLimit(lat, lon)
            main.post { limitMph = v; limitLat = lat; limitLon = lon; limitBusy = false; notifyUi() }
        }
    }

    // ---------- camera ahead ----------
    private fun checkAhead(l: Location) {
        var best: Ahead? = null
        val r = Nav.route
        if (r != null && !Nav.offRoute) {
            for ((s, at) in Nav.routeSpots) {
                if (!s.kind.alert) continue
                val d = at - Nav.prog
                if (d > 10 && d < 900) { best = Ahead(s, d); break }
            }
        } else {
            val moving = l.hasSpeed() && l.speed > 2f
            for (s in spots) {
                if (!s.kind.alert) continue
                val d = Geo.dist(l.latitude, l.longitude, s.lat, s.lon)
                if (d > 700 || d < 15) continue
                if (moving && Geo.angleDiff(heading, Geo.bearing(l.latitude, l.longitude, s.lat, s.lon)) > 30) continue
                if (!moving && d > 250) continue
                if (best == null || d < best.meters) best = Ahead(s, d)
            }
        }
        // shared driver reports (police, accidents, cameras, road work, hazards) ahead of the car
        val moving = l.hasSpeed() && l.speed > 2f
        for (r in Reports.alive()) {
            if (r.mine && System.currentTimeMillis() - r.at < 5 * 60_000) continue // the one you just made
            val d = Geo.dist(l.latitude, l.longitude, r.lat, r.lon)
            if (d > 800 || d < 15) continue
            if (moving && Geo.angleDiff(heading, Geo.bearing(l.latitude, l.longitude, r.lat, r.lon)) > 30) continue
            if (!moving && d > 250) continue
            if (best == null || d < best.meters) best = Ahead(r, d)
        }
        ahead = best
        val b = best ?: return
        val now = System.currentTimeMillis()
        if (b.meters < 520 && now - (warned[b.id] ?: 0L) > 10 * 60_000) {
            warned[b.id] = now
            Voice.say("${b.say} ahead, ${Geo.spoken(b.meters)}.")
        }
    }
}
