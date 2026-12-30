package com.deezi.streetradar.car

import android.Manifest
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarColor
import androidx.car.app.model.Distance
import androidx.car.app.model.ParkedOnlyOnClickListener
import androidx.car.app.model.Template
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.NavigationManagerCallback
import androidx.car.app.navigation.model.Destination
import androidx.car.app.navigation.model.Maneuver
import androidx.car.app.navigation.model.MessageInfo
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.navigation.model.RoutingInfo
import androidx.car.app.navigation.model.Step
import androidx.car.app.navigation.model.TravelEstimate
import androidx.car.app.navigation.model.Trip
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.deezi.streetradar.core.*
import java.time.ZonedDateTime
import kotlin.math.max
import kotlin.math.roundToInt

/** The main car screen: the map with the turn card while driving a route. */
class MapScreen(ctx: CarContext, private val renderer: MapRenderer) : Screen(ctx) {
    private val navMgr = ctx.getCarService(NavigationManager::class.java)
    private var navStarted = false
    private var lastInvalidate = 0L
    private var pending = false
    private val listener: () -> Unit = { onDrive() }

    init {
        navMgr.setNavigationManagerCallback(object : NavigationManagerCallback {
            override fun onStopNavigation() { Nav.stop() }
            override fun onAutoDriveEnabled() {}
        })
        lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onCreate(owner: LifecycleOwner) { Drive.addListener(listener) }
            override fun onDestroy(owner: LifecycleOwner) {
                Drive.removeListener(listener)
                if (navStarted) try { navMgr.navigationEnded() } catch (_: Exception) {}
                navStarted = false
            }
        })
    }

    private fun onDrive() {
        val routing = Nav.route != null
        if (routing && !navStarted) { try { navMgr.navigationStarted(); navStarted = true } catch (_: Exception) {} }
        if (!routing && !Nav.busy && navStarted) { try { navMgr.navigationEnded() } catch (_: Exception) {}; navStarted = false }
        if (navStarted) updateTrip()
        // the car host limits how often a screen redraws, so at most about once a second
        val wait = 1000 - (System.currentTimeMillis() - lastInvalidate)
        if (wait <= 0) { lastInvalidate = System.currentTimeMillis(); invalidate() }
        else if (!pending) {
            pending = true
            Drive.main.postDelayed({ pending = false; lastInvalidate = System.currentTimeMillis(); invalidate() }, wait)
        }
    }

    private fun icon(kind: String) = Icons.car(Icons.button(kind))

    override fun onGetTemplate(): Template {
        val b = NavigationTemplate.Builder()
        b.setBackgroundColor(CarColor.createCustom(0xFF101418.toInt(), 0xFF101418.toInt()))

        val strip = ActionStrip.Builder()
        val perm = Drive.hasLocationPermission(carContext)
        if (!perm) {
            strip.addAction(Action.Builder().setTitle("Allow location")
                .setOnClickListener(ParkedOnlyOnClickListener.create { askLocation() }).build())
        }
        if (Nav.active) {
            strip.addAction(Action.Builder().setTitle("Stop").setOnClickListener { Nav.stop(); renderer.recenter() }.build())
            if (Nav.route != null) strip.addAction(Action.Builder().setTitle("Route").setOnClickListener { renderer.overview() }.build())
        } else {
            strip.addAction(Action.Builder().setIcon(icon("search")).setTitle("Search")
                .setOnClickListener { screenManager.push(SearchScreen(carContext)) }.build())
            strip.addAction(Action.Builder().setIcon(icon("radar")).setTitle("Places")
                .setOnClickListener { screenManager.push(PlacesScreen(carContext)) }.build())
        }
        // one-tap driver report, shared with everyone using Street Radar (needs location, so only once it's allowed)
        if (perm) strip.addAction(Action.Builder().setTitle("Report")
            .setOnClickListener { screenManager.push(ReportScreen(carContext)) }.build())
        strip.addAction(Action.Builder().setTitle("Settings")
            .setOnClickListener { screenManager.push(SettingsScreen(carContext, renderer)) }.build())
        b.setActionStrip(strip.build())

        b.setMapActionStrip(ActionStrip.Builder()
            .addAction(Action.PAN)
            .addAction(Action.Builder().setIcon(icon("plus")).setOnClickListener { renderer.zoom(1.0) }.build())
            .addAction(Action.Builder().setIcon(icon("minus")).setOnClickListener { renderer.zoom(-1.0) }.build())
            .addAction(Action.Builder().setIcon(icon("center")).setOnClickListener { renderer.recenter() }.build())
            .build())
        b.setPanModeListener { _ -> }

        val r = Nav.route
        val d = Nav.dest
        if (r != null && d != null) {
            val s = Nav.nextStep()
            if (s != null) {
                val ri = RoutingInfo.Builder().setCurrentStep(step(s, d.name), distance(max(0.0, s.at - Nav.prog)))
                Nav.stepAfter(s)?.let { ri.setNextStep(step(it, d.name)) }
                b.setNavigationInfo(ri.build())
            }
            b.setDestinationTravelEstimate(estimate())
        } else {
            val msg = when {
                !perm -> Pair("Location is off", "Tap Allow location, then accept on your phone.")
                Nav.message != null -> Pair(Nav.message!!, "")
                Drive.loc == null -> Pair("Waiting for GPS", "Street Radar starts as soon as your phone finds you.")
                else -> null
            }
            if (msg != null) b.setNavigationInfo(MessageInfo.Builder(msg.first).apply { if (msg.second.isNotEmpty()) setText(msg.second) }.build())
        }
        return b.build()
    }

    private fun askLocation() {
        carContext.requestPermissions(listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) { granted, _ ->
            if (granted.contains(Manifest.permission.ACCESS_FINE_LOCATION)) {
                Drive.restart(carContext)
                DriveService.start(carContext)
            } else {
                CarToast.makeText(carContext, "Location is needed for the radar", CarToast.LENGTH_LONG).show()
            }
            invalidate()
        }
    }

    private fun estimate(): TravelEstimate {
        val sec = Nav.remainingSec.roundToInt().toLong()
        return TravelEstimate.Builder(distance(Nav.remaining), ZonedDateTime.now().plusSeconds(sec))
            .setRemainingTimeSeconds(sec)
            .build()
    }

    private fun updateTrip() {
        val r = Nav.route ?: return
        val d = Nav.dest ?: return
        val s = Nav.nextStep() ?: return
        try {
            val te = estimate()
            val stepTe = TravelEstimate.Builder(distance(max(0.0, s.at - Nav.prog)),
                ZonedDateTime.now().plusSeconds((r.duration * max(0.0, s.at - Nav.prog) / max(1.0, r.total)).toLong())).build()
            navMgr.updateTrip(Trip.Builder()
                .addStep(step(s, d.name), stepTe)
                .addDestination(Destination.Builder().setName(d.name).setAddress(d.address.ifBlank { " " }).build(), te)
                .build())
        } catch (_: Exception) {}
    }

    private fun step(s: RouteStep, dest: String): Step {
        val sb = Step.Builder(Router.instruction(s, dest)).setManeuver(maneuver(s))
        if (s.name.isNotBlank()) sb.setRoad(s.name)
        return sb.build()
    }

    private fun maneuver(s: RouteStep): Maneuver {
        val m = s.modifier
        val left = m.contains("left"); val right = m.contains("right")
        val key: String
        val type: Int
        when {
            s.type == "arrive" -> { key = "arrive"; type = Maneuver.TYPE_DESTINATION }
            s.type == "roundabout" || s.type == "rotary" || s.type == "roundabout turn" -> {
                key = "round"
                type = if (s.exit > 0) Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW else Maneuver.TYPE_ROUNDABOUT_ENTER_CCW
            }
            s.type == "fork" -> { key = if (left) "slight left" else if (right) "slight right" else "straight"
                type = if (left) Maneuver.TYPE_FORK_LEFT else if (right) Maneuver.TYPE_FORK_RIGHT else Maneuver.TYPE_STRAIGHT }
            s.type == "merge" -> { key = if (left) "slight left" else if (right) "slight right" else "straight"
                type = if (left) Maneuver.TYPE_MERGE_LEFT else if (right) Maneuver.TYPE_MERGE_RIGHT else Maneuver.TYPE_MERGE_SIDE_UNSPECIFIED }
            s.type == "on ramp" -> { key = if (left) "slight left" else if (right) "slight right" else "straight"
                type = if (left) Maneuver.TYPE_ON_RAMP_NORMAL_LEFT else if (right) Maneuver.TYPE_ON_RAMP_NORMAL_RIGHT else Maneuver.TYPE_STRAIGHT }
            s.type == "off ramp" -> { key = if (left) "slight left" else if (right) "slight right" else "straight"
                type = if (left) Maneuver.TYPE_OFF_RAMP_NORMAL_LEFT else if (right) Maneuver.TYPE_OFF_RAMP_NORMAL_RIGHT else Maneuver.TYPE_STRAIGHT }
            m == "uturn" -> { key = "uturn"; type = Maneuver.TYPE_U_TURN_LEFT }
            m == "sharp left" -> { key = "left"; type = Maneuver.TYPE_TURN_SHARP_LEFT }
            m == "sharp right" -> { key = "right"; type = Maneuver.TYPE_TURN_SHARP_RIGHT }
            m == "slight left" -> { key = "slight left"; type = Maneuver.TYPE_TURN_SLIGHT_LEFT }
            m == "slight right" -> { key = "slight right"; type = Maneuver.TYPE_TURN_SLIGHT_RIGHT }
            left -> { key = "left"; type = Maneuver.TYPE_TURN_NORMAL_LEFT }
            right -> { key = "right"; type = Maneuver.TYPE_TURN_NORMAL_RIGHT }
            else -> { key = "straight"; type = Maneuver.TYPE_STRAIGHT }
        }
        val mb = Maneuver.Builder(type).setIcon(Icons.car(Icons.maneuver(key)))
        if (type == Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW) mb.setRoundaboutExitNumber(s.exit)
        return mb.build()
    }

    private fun distance(m: Double): Distance {
        val ft = m * 3.28084
        return if (ft < 528) Distance.create(max(0.0, (ft / 50).roundToInt() * 50.0), Distance.UNIT_FEET)
        else Distance.create(((m / 1609.344) * 10).roundToInt() / 10.0, Distance.UNIT_MILES)
    }
}
