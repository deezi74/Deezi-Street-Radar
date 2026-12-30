package com.deezi.streetradar.car

import android.app.Presentation
import android.graphics.Color
import android.graphics.Point
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.car.app.CarContext
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer
import com.deezi.streetradar.core.*
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.sources.GeoJsonSource
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min

/**
 * Draws the Street Radar map on the car screen. The car gives us a Surface; we put a virtual display
 * on it and show a normal MapLibre map view there, with the speed, limit and camera-ahead overlays on top.
 */
class MapRenderer(private val ctx: CarContext) : SurfaceCallback {
    private var vd: VirtualDisplay? = null
    private var pres: Presentation? = null
    private var mapView: MapView? = null
    private var map: MapLibreMap? = null
    private var style: Style? = null
    private var styleKey = ""
    private var width = 0
    private var height = 0
    private var visible = Rect()

    private var hud: FrameLayout? = null
    private var speedView: TextView? = null
    private var limitView: TextView? = null
    private var alertView: TextView? = null
    private var pillView: TextView? = null
    private var noteView: TextView? = null

    var following = true
        private set
    private var zoomOffset = 0.0
    private var lastSpots: List<Spot>? = null
    private var lastReports: List<Report>? = null
    private var lastShowOther = false
    private var lastRoute: Route? = null
    private var lastDest: Place? = null

    private val listener: () -> Unit = { refresh() }

    override fun onSurfaceAvailable(c: SurfaceContainer) {
        val surface = c.surface ?: return
        release()
        width = c.width; height = c.height
        if (visible.isEmpty) visible = Rect(0, 0, width, height)
        try {
            val dm = ctx.getSystemService(DisplayManager::class.java)
            val v = dm.createVirtualDisplay("StreetRadarCar", c.width, c.height, c.dpi, surface,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY)
            vd = v
            val p = Presentation(ctx, v.display)
            pres = p
            val pc = p.context
            val root = FrameLayout(pc)
            val opts = MapLibreMapOptions.createFromAttributes(pc)
                .textureMode(Prefs.textureMode)
                .logoEnabled(false)
                .attributionEnabled(false)
                .compassEnabled(false)
            val mv = MapView(pc, opts)
            mapView = mv
            root.addView(mv, FrameLayout.LayoutParams(-1, -1))
            buildHud(root)
            mv.onCreate(null)
            p.setContentView(root)
            p.show()
            mv.onStart()
            mv.onResume()
            mv.getMapAsync { m ->
                map = m
                m.uiSettings.setLogoEnabled(false)
                m.uiSettings.setAttributionEnabled(false)
                m.uiSettings.setCompassEnabled(false)
                m.setMinZoomPreference(3.0)
                m.setMaxZoomPreference(19.5)
                val l = Drive.loc
                // until GPS answers, start over the Mississippi Coast
                m.moveCamera(CameraUpdateFactory.newCameraPosition(CameraPosition.Builder()
                    .target(if (l != null) LatLng(l.latitude, l.longitude) else LatLng(30.31, -89.33))
                    .zoom(if (l != null) 15.5 else 10.5).build()))
                loadStyle(force = true)
            }
            Drive.addListener(listener)
        } catch (e: Exception) {
            release()
        }
    }

    override fun onSurfaceDestroyed(c: SurfaceContainer) { release() }

    override fun onVisibleAreaChanged(r: Rect) {
        visible = Rect(r)
        layoutHud()
        refresh()
    }

    override fun onStableAreaChanged(r: Rect) {}

    override fun onScroll(distanceX: Float, distanceY: Float) {
        val m = map ?: return
        following = false
        m.cancelTransitions()
        m.scrollBy(-distanceX, -distanceY, 0)
    }

    override fun onScale(focusX: Float, focusY: Float, scaleFactor: Float) {
        val m = map ?: return
        val dz = ln(scaleFactor.toDouble()) / ln(2.0)
        if (following) { zoomOffset = (zoomOffset + dz).coerceIn(-5.0, 3.0); refresh(); return }
        val pt = if (focusX < 0 || focusY < 0) Point(visible.centerX(), visible.centerY()) else Point(focusX.toInt(), focusY.toInt())
        m.moveCamera(CameraUpdateFactory.zoomBy(dz, pt))
    }

    fun zoom(step: Double) {
        val m = map ?: return
        if (following) { zoomOffset = (zoomOffset + step).coerceIn(-5.0, 3.0); refresh() }
        else m.easeCamera(CameraUpdateFactory.zoomBy(step), 300)
    }

    fun recenter() { following = true; zoomOffset = 0.0; refresh() }

    /** Shows the whole route, north up, until the driver taps recenter. */
    fun overview() {
        val m = map ?: return
        val r = Nav.route ?: return
        following = false
        var s = 90.0; var w = 180.0; var n = -90.0; var e = -180.0
        for (i in r.lats.indices) { s = min(s, r.lats[i]); n = max(n, r.lats[i]); w = min(w, r.lons[i]); e = max(e, r.lons[i]) }
        val b = org.maplibre.android.geometry.LatLngBounds.Builder().include(LatLng(s, w)).include(LatLng(n, e)).build()
        val pad = intArrayOf(visible.left + 60, visible.top + 60, width - visible.right + 60, height - visible.bottom + 60)
        m.easeCamera(CameraUpdateFactory.newLatLngBounds(b, pad[0], pad[1], pad[2], pad[3]), 900)
    }

    /** Reloads the map look after a settings change. */
    fun reloadStyle() { loadStyle(force = false); refresh() }

    fun release() {
        Drive.removeListener(listener)
        try { mapView?.onPause(); mapView?.onStop(); mapView?.onDestroy() } catch (_: Exception) {}
        try { pres?.dismiss() } catch (_: Exception) {}
        try { vd?.release() } catch (_: Exception) {}
        mapView = null; map = null; style = null; pres = null; vd = null; styleKey = ""
        hud = null; lastSpots = null; lastReports = null; lastRoute = null; lastDest = null
    }

    // ---------- style ----------
    private fun loadStyle(force: Boolean) {
        val m = map ?: return
        val key = Prefs.theme + (if (Prefs.satellite) "-sat" else "")
        if (!force && key == styleKey) return
        styleKey = key
        val json = try {
            ctx.assets.open("styles/$key.json").bufferedReader().use { it.readText() }
        } catch (_: Exception) {
            ctx.assets.open("styles/night.json").bufferedReader().use { it.readText() }
        }
        val st = JSONObject(json)
        val src = st.getJSONObject("sources")
        val empty = { JSONObject().put("type", "geojson").put("data", JSONObject().put("type", "FeatureCollection").put("features", JSONArray())) }
        for (id in listOf("sr-route", "sr-spots", "sr-reports", "sr-dest", "sr-me")) src.put(id, empty())
        val layers = st.getJSONArray("layers")
        val lw = { a: Double, b: Double, c: Double -> JSONArray("[\"interpolate\",[\"linear\"],[\"zoom\"],10,$a,16,$b,19,$c]") }
        layers.put(JSONObject("""{"id":"sr-route-case","type":"line","source":"sr-route","layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#1b0530","line-opacity":0.85}}""")
            .also { it.getJSONObject("paint").put("line-width", lw(6.0, 15.0, 28.0)) })
        layers.put(JSONObject("""{"id":"sr-route","type":"line","source":"sr-route","layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#c04dff"}}""")
            .also { it.getJSONObject("paint").put("line-width", lw(3.0, 9.0, 18.0)) })
        layers.put(JSONObject("""{"id":"sr-spots","type":"symbol","source":"sr-spots","layout":{"icon-image":["get","icon"],"icon-allow-overlap":true,"icon-ignore-placement":true,"icon-size":["interpolate",["linear"],["zoom"],9,0.35,14,0.6,18,0.85]}}"""))
        layers.put(JSONObject("""{"id":"sr-reports","type":"symbol","source":"sr-reports","layout":{"icon-image":["get","icon"],"icon-allow-overlap":true,"icon-ignore-placement":true,"icon-size":["interpolate",["linear"],["zoom"],9,0.4,14,0.65,18,0.9]}}"""))
        layers.put(JSONObject("""{"id":"sr-dest","type":"symbol","source":"sr-dest","layout":{"icon-image":"sr-dest","icon-anchor":"bottom","icon-allow-overlap":true,"icon-ignore-placement":true,"icon-size":0.8}}"""))
        layers.put(JSONObject("""{"id":"sr-me","type":"symbol","source":"sr-me","layout":{"icon-image":"sr-me","icon-rotate":["get","b"],"icon-rotation-alignment":"map","icon-pitch-alignment":"map","icon-allow-overlap":true,"icon-ignore-placement":true,"icon-size":0.8}}"""))

        val b = Style.Builder().fromJson(st.toString())
            .withImage("sr-me", Icons.meArrow())
            .withImage("sr-dest", Icons.waypoint())
        Kind.values().forEach { k -> b.withImage(k.icon, Icons.spot(k)) }
        ReportType.values().forEach { t -> b.withImage(t.icon, Icons.report(t)) }
        lastReports = null
        lastSpots = null; lastRoute = null; lastDest = null
        m.setStyle(b) { s -> style = s; refresh() }
    }

    // ---------- overlays ----------
    private fun dp(v: Float): Int {
        val ctxp = pres?.context ?: ctx
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctxp.resources.displayMetrics).toInt()
    }

    private fun bg(color: Int, radius: Float, stroke: Int = 0, strokeColor: Int = 0) = GradientDrawable().apply {
        setColor(color); cornerRadius = radius
        if (stroke > 0) setStroke(stroke, strokeColor)
    }

    private fun text(sizeSp: Float, bold: Boolean = true): TextView {
        val t = TextView(pres!!.context)
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
        t.setTextColor(Color.WHITE)
        if (bold) t.typeface = Typeface.DEFAULT_BOLD
        t.gravity = Gravity.CENTER
        return t
    }

    private fun buildHud(root: FrameLayout) {
        val h = FrameLayout(pres!!.context)
        hud = h
        root.addView(h, FrameLayout.LayoutParams(-1, -1))

        val col = LinearLayout(pres!!.context)
        col.orientation = LinearLayout.VERTICAL
        col.gravity = Gravity.CENTER_HORIZONTAL
        val lim = text(20f)
        lim.setTextColor(Color.BLACK)
        lim.background = bg(Color.WHITE, dp(8f).toFloat(), dp(3f), Color.BLACK)
        lim.setPadding(dp(8f), dp(4f), dp(8f), dp(4f))
        lim.visibility = View.GONE
        limitView = lim
        val spd = text(22f)
        spd.background = bg(0xE6101418.toInt(), dp(30f).toFloat(), dp(3f), 0xFF2FF3E0.toInt())
        val sz = dp(60f)
        spd.layoutParams = LinearLayout.LayoutParams(sz, sz).apply { topMargin = dp(6f) }
        speedView = spd
        col.addView(lim)
        col.addView(spd)
        h.addView(col, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END).apply { setMargins(dp(10f), dp(10f), dp(12f), dp(10f)) })

        val al = text(18f)
        al.setPadding(dp(16f), dp(8f), dp(16f), dp(8f))
        al.visibility = View.GONE
        alertView = al
        h.addView(al, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(44f) })

        val pill = text(14f)
        pill.background = bg(0xE6101418.toInt(), dp(14f).toFloat(), dp(2f), 0xFFC04DFF.toInt())
        pill.setPadding(dp(12f), dp(4f), dp(12f), dp(4f))
        pill.visibility = View.GONE
        pillView = pill
        h.addView(pill, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(10f) })

        val note = text(15f)
        note.background = bg(0xCC101418.toInt(), dp(10f).toFloat())
        note.setPadding(dp(12f), dp(6f), dp(12f), dp(6f))
        note.visibility = View.GONE
        noteView = note
        h.addView(note, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))

        val attr = text(9f, bold = false)
        attr.text = "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles"
        attr.setTextColor(0xCCFFFFFF.toInt())
        attr.setShadowLayer(3f, 0f, 0f, Color.BLACK)
        h.addView(attr, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(6f), 0, 0, dp(2f)) })
        layoutHud()
    }

    private fun layoutHud() {
        val h = hud ?: return
        val lp = h.layoutParams as? FrameLayout.LayoutParams ?: return
        lp.width = visible.width(); lp.height = visible.height()
        lp.leftMargin = visible.left; lp.topMargin = visible.top
        lp.gravity = Gravity.TOP or Gravity.START
        h.layoutParams = lp
    }

    private fun refresh() {
        val m = map ?: return
        val s = style
        val l = Drive.loc
        if (s != null && s.isFullyLoaded) {
            if (lastSpots !== Drive.spots || lastShowOther != Prefs.showOther) {
                lastSpots = Drive.spots; lastShowOther = Prefs.showOther
                s.getSourceAs<GeoJsonSource>("sr-spots")?.setGeoJson(Spots.toGeoJson(Drive.spots, Prefs.showOther))
            }
            if (lastReports !== Reports.list) {
                lastReports = Reports.list
                s.getSourceAs<GeoJsonSource>("sr-reports")?.setGeoJson(Reports.toGeoJson())
            }
            val r = Nav.route
            if (r !== lastRoute) {
                lastRoute = r
                val coords = JSONArray()
                if (r != null) for (i in r.lats.indices) coords.put(JSONArray().put(r.lons[i]).put(r.lats[i]))
                s.getSourceAs<GeoJsonSource>("sr-route")?.setGeoJson(
                    if (r == null) EMPTY else JSONObject().put("type", "Feature").put("properties", JSONObject())
                        .put("geometry", JSONObject().put("type", "LineString").put("coordinates", coords)).toString())
            }
            val d = Nav.dest
            if (d !== lastDest) {
                lastDest = d
                s.getSourceAs<GeoJsonSource>("sr-dest")?.setGeoJson(if (d == null) EMPTY else point(d.lat, d.lon, 0.0))
            }
            if (l != null) s.getSourceAs<GeoJsonSource>("sr-me")?.setGeoJson(point(l.latitude, l.longitude, Drive.heading))
        }
        if (l != null && following) {
            val mph = Drive.speedMph ?: 0
            val baseZoom = when { mph > 55 -> 14.6; mph > 35 -> 15.4; else -> 16.3 }
            val zoom = (baseZoom + zoomOffset).coerceIn(3.0, 19.5)
            val threeD = Prefs.threeD
            val top = visible.top + (visible.height() * (if (threeD) 0.42 else 0.3))
            val pos = CameraPosition.Builder()
                .target(LatLng(l.latitude, l.longitude))
                .zoom(zoom)
                .bearing(if (threeD || Nav.route != null) Drive.heading else 0.0)
                .tilt(if (threeD) 55.0 else 0.0)
                .padding(visible.left.toDouble(), top, (width - visible.right).toDouble(), (height - visible.bottom).toDouble())
                .build()
            m.easeCamera(CameraUpdateFactory.newCameraPosition(pos), 900, false)
        }
        paintHud(l)
    }

    private fun paintHud(l: android.location.Location?) {
        val mph = Drive.speedMph
        speedView?.text = if (mph == null) "--" else mph.toString()
        val lim = Drive.limitMph
        limitView?.let {
            if (lim == null) it.visibility = View.GONE
            else { it.visibility = View.VISIBLE; it.text = "LIMIT\n$lim" }
        }
        val over = lim != null && mph != null && mph > lim + 2
        speedView?.background = bg(if (over) 0xE6D0182A.toInt() else 0xE6101418.toInt(), dp(30f).toFloat(), dp(3f), if (over) Color.WHITE else 0xFF2FF3E0.toInt())

        val a = Drive.ahead
        alertView?.let {
            if (a == null) it.visibility = View.GONE
            else {
                it.visibility = View.VISIBLE
                it.text = "${a.label} ahead · ${Geo.fmt(a.meters)}"
                it.background = bg(a.color, dp(14f).toFloat(), dp(3f), Color.WHITE)
            }
        }
        pillView?.let {
            if (Nav.route == null) it.visibility = View.GONE
            else {
                val c = Nav.camsAhead()
                it.visibility = View.VISIBLE
                it.text = if (c.first == 0 && c.second == 0) "No cameras on this route"
                else "${c.first} camera${if (c.first == 1) "" else "s"} on this route" + if (c.second > 0) " · ${c.second} police" else ""
            }
        }
        val note = when {
            !Drive.hasLocationPermission(ctx) -> "Allow location on your phone"
            l == null -> "Waiting for GPS…"
            Nav.message != null -> Nav.message
            Drive.spotsNote != null && Drive.spots.isEmpty() -> Drive.spotsNote
            else -> null
        }
        noteView?.let { if (note == null) it.visibility = View.GONE else { it.visibility = View.VISIBLE; it.text = note } }
    }

    private fun point(lat: Double, lon: Double, b: Double) = JSONObject().put("type", "Feature")
        .put("properties", JSONObject().put("b", b))
        .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(lon).put(lat))).toString()

    companion object {
        private const val EMPTY = "{\"type\":\"FeatureCollection\",\"features\":[]}"
    }
}
