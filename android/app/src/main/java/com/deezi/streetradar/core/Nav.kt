package com.deezi.streetradar.core

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Turn-by-turn state: progress along the route, the next turn, voice prompts and rerouting. */
object Nav {
    var route: Route? = null; private set
    var dest: Place? = null; private set
    var prog = 0.0; private set
    var offRoute = false; private set
    var busy = false; private set
    var message: String? = null
    private var seg = 0
    private var offN = 0
    private var lastRoute = 0L
    private val spoken = HashSet<String>()
    /** Alert spots along the route: spot and its distance from the route start. */
    var routeSpots: List<Pair<Spot, Double>> = emptyList(); private set

    val active: Boolean get() = route != null || busy

    /** [distance to route m, segment, t, along m] */
    fun locate(lats: DoubleArray, lons: DoubleArray, cum: DoubleArray, lat: Double, lon: Double, from: Int, to: Int): DoubleArray {
        var bd = Double.MAX_VALUE; var bs = 0; var bt = 0.0
        val end = min(lats.size - 1, to)
        for (i in max(0, from) until end) {
            val q = Geo.proj(lat, lon, lats[i], lons[i], lats[i + 1], lons[i + 1])
            if (q[0] < bd) { bd = q[0]; bs = i; bt = q[1] }
        }
        val along = if (lats.size > 1) cum[bs] + bt * (cum[bs + 1] - cum[bs]) else 0.0
        return doubleArrayOf(bd, bs.toDouble(), bt, along)
    }

    /** Starts a route from the current position. Runs the network call on the background thread. */
    fun start(p: Place) {
        val loc = Drive.loc
        if (loc == null) { message = "Waiting for GPS before routing"; Drive.notifyUi(); return }
        busy = true; dest = p; message = "Finding a route to ${p.name}"
        Drive.notifyUi()
        Drive.bg.execute {
            try {
                val r = Router.request(loc.latitude, loc.longitude, p.lat, p.lon)
                Drive.main.post {
                    if (dest !== p) return@post
                    set(r)
                    Prefs.addRecent(p)
                    val c = camsAhead()
                    val tail = if (c.first > 0) ", ${c.first} camera${if (c.first == 1) "" else "s"} on the way" else ""
                    Voice.say("Route to ${p.name}. ${sayTime(r.duration)}$tail.", true)
                    Drive.loadAlongRoute(r)
                }
            } catch (e: Exception) {
                Drive.main.post {
                    if (dest !== p) return@post
                    busy = false; route = null; dest = null
                    message = "No route: " + (e.message ?: "server busy")
                    Voice.say("I could not get a route.")
                    Drive.notifyUi()
                }
            }
        }
    }

    private fun set(r: Route) {
        route = r; busy = false; message = null; prog = 0.0; seg = 0; offN = 0; offRoute = false
        lastRoute = System.currentTimeMillis(); spoken.clear()
        matchSpots()
        Drive.loc?.let { onFix(it.latitude, it.longitude) }
        Drive.notifyUi()
    }

    fun stop() {
        route = null; dest = null; busy = false; message = null; routeSpots = emptyList()
        Voice.stop()
        Drive.notifyUi()
    }

    fun matchSpots() {
        val r = route ?: return
        val out = ArrayList<Pair<Spot, Double>>()
        for (s in Drive.spots) {
            if (!s.kind.alert && s.kind != Kind.POLICE) continue
            val q = locate(r.lats, r.lons, r.cum, s.lat, s.lon, 0, r.lats.size)
            val limit = if (s.kind == Kind.POLICE) 80.0 else 35.0
            if (q[0] <= limit) out.add(Pair(s, q[3]))
        }
        routeSpots = out.sortedBy { it.second }
    }

    /** cameras ahead, police stations ahead */
    fun camsAhead(): Pair<Int, Int> {
        val a = routeSpots.filter { it.second > prog + 10 }
        return Pair(a.count { it.first.kind.cam }, a.count { it.first.kind == Kind.POLICE })
    }

    fun nextStep(): RouteStep? {
        val r = route ?: return null
        return r.steps.firstOrNull { it.at > prog + 3 } ?: RouteStep("arrive", "straight", 0, dest?.name ?: "", r.total, 0.0, 0.0)
    }

    fun stepAfter(s: RouteStep?): RouteStep? {
        val r = route ?: return null
        if (s == null) return null
        val i = r.steps.indexOf(s)
        return if (i >= 0 && i + 1 < r.steps.size) r.steps[i + 1] else null
    }

    val remaining: Double get() = route?.let { max(0.0, it.total - prog) } ?: 0.0
    val remainingSec: Double get() = route?.let { it.duration * (remaining / max(1.0, it.total)) } ?: 0.0

    fun onFix(lat: Double, lon: Double) {
        val r = route ?: return
        var q = locate(r.lats, r.lons, r.cum, lat, lon, seg - 5, seg + 80)
        if (q[0] > 60) q = locate(r.lats, r.lons, r.cum, lat, lon, 0, r.lats.size)
        if (q[0] > 50) {
            offN++
            if (offN >= 3) { offRoute = true; reroute(lat, lon) }
        } else {
            if (offRoute) Voice.say("You are back on your route.")
            offN = 0; offRoute = false
            seg = q[1].toInt()
            prog = max(prog, q[3]).let { if (q[3] < prog - 200) q[3] else it }
        }
        speakTurns()
        if (remaining < 30) {
            Voice.say("You have arrived at ${dest?.name ?: "your destination"}.", true)
            route = null; dest = null; routeSpots = emptyList()
        }
    }

    private fun speakTurns() {
        val r = route ?: return
        val s = nextStep() ?: return
        val d = s.at - prog
        val key = "${s.at.roundToInt()}"
        val text = Router.instruction(s, dest?.name ?: "your destination")
        if (d < 160 && spoken.add("$key-near")) {
            spoken.add("$key-far")
            val then = stepAfter(s)?.takeIf { it.at - s.at < 120 }
            Voice.say(text + if (then != null) ", then " + Router.instruction(then, dest?.name ?: "").replaceFirstChar { it.lowercase() } else "")
        } else if (d in 600.0..1300.0 && spoken.add("$key-far")) {
            Voice.say("In ${Geo.spoken(d)}, ${text.replaceFirstChar { it.lowercase() }}")
        }
        if (r.steps.isEmpty()) return
    }

    private fun reroute(lat: Double, lon: Double) {
        val p = dest ?: return
        if (busy || System.currentTimeMillis() - lastRoute < 15000) return // at most one reroute every 15 seconds
        busy = true; lastRoute = System.currentTimeMillis()
        Drive.bg.execute {
            try {
                val r = Router.request(lat, lon, p.lat, p.lon)
                Drive.main.post {
                    if (dest !== p) return@post
                    set(r)
                    Voice.say("New route. ${sayTime(r.duration)}.")
                }
            } catch (_: Exception) {
                Drive.main.post { busy = false; lastRoute = System.currentTimeMillis() }
            }
        }
    }

    fun sayTime(sec: Double): String {
        val m = max(1, (sec / 60).roundToInt())
        return if (m < 60) "$m minute${if (m == 1) "" else "s"}" else "${m / 60} hour${if (m / 60 == 1) "" else "s"} ${m % 60} minutes"
    }

    fun fmtTime(sec: Double): String {
        val m = max(1, (sec / 60).roundToInt())
        return if (m < 60) "$m min" else "${m / 60} h ${m % 60} min"
    }
}
