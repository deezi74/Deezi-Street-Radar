package com.deezi.streetradar.car

import android.content.Intent
import android.net.Uri
import androidx.car.app.AppManager
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.deezi.streetradar.core.*

class RadarSession : Session() {
    private lateinit var renderer: MapRenderer

    override fun onCreateScreen(intent: Intent): Screen {
        renderer = MapRenderer(carContext)
        carContext.getCarService(AppManager::class.java).setSurfaceCallback(renderer)
        lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onCreate(owner: LifecycleOwner) {
                Drive.start(carContext)
                if (Drive.hasLocationPermission(carContext)) DriveService.start(carContext)
            }
            override fun onDestroy(owner: LifecycleOwner) {
                renderer.release()
                Drive.stop()
                DriveService.stop(carContext)
            }
        })
        val screen = MapScreen(carContext, renderer)
        handle(intent)
        return screen
    }

    override fun onNewIntent(intent: Intent) {
        handle(intent)
        carContext.getCarService(androidx.car.app.ScreenManager::class.java).popToRoot()
    }

    /** "Navigate to ..." from Google Assistant or another app arrives as a geo: link. */
    private fun handle(intent: Intent) {
        if (intent.action != CarContext.ACTION_NAVIGATE) return
        val uri: Uri = intent.data ?: return
        val ssp = uri.schemeSpecificPart ?: return
        val coords = ssp.substringBefore("?").split(",")
        val q = Uri.decode(ssp.substringAfter("q=", "")).trim()
        val lat = coords.getOrNull(0)?.toDoubleOrNull() ?: 0.0
        val lon = coords.getOrNull(1)?.toDoubleOrNull() ?: 0.0
        if (lat != 0.0 || lon != 0.0) {
            Nav.start(Place(if (q.isNotBlank()) q else "your destination", "", lat, lon))
            return
        }
        if (q.isBlank()) return
        Nav.message = "Looking up $q"
        Drive.notifyUi()
        Drive.bg.execute {
            val l = Drive.loc
            val found = try { Places.search(q, l?.latitude, l?.longitude).minByOrNull { it.meters } } catch (_: Exception) { null }
            Drive.main.post {
                Nav.message = null
                if (found != null) Nav.start(found)
                else { CarToast.makeText(carContext, "Couldn't find $q", CarToast.LENGTH_LONG).show(); Drive.notifyUi() }
            }
        }
    }
}
