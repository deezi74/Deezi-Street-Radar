package com.deezi.streetradar

import android.app.Application
import com.deezi.streetradar.core.Prefs
import org.maplibre.android.MapLibre

class StreetRadarApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Prefs.init(this)
        // The map tiles come from OpenFreeMap (no API key needed).
        MapLibre.getInstance(this)
    }
}
