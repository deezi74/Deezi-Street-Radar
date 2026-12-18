package com.deezi.streetradar.car

import androidx.car.app.CarAppService
import androidx.car.app.Session
import androidx.car.app.validation.HostValidator

/** Entry point Android Auto binds to when the phone is plugged into the car. */
class StreetRadarCarAppService : CarAppService() {
    // This app is installed by hand (not from Play), so every Android Auto host is allowed to show it.
    override fun createHostValidator(): HostValidator = HostValidator.ALLOW_ALL_HOSTS_VALIDATOR

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onCreateSession(): Session = RadarSession()
}
