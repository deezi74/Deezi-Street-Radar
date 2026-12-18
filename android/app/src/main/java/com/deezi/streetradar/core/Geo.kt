package com.deezi.streetradar.core

import kotlin.math.*

object Geo {
    private const val R = 6371008.8
    private const val RAD = PI / 180

    fun dist(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val dLat = (lat2 - lat1) * RAD
        val dLon = (lon2 - lon1) * RAD
        val a = sin(dLat / 2).pow(2) + cos(lat1 * RAD) * cos(lat2 * RAD) * sin(dLon / 2).pow(2)
        return 2 * R * asin(min(1.0, sqrt(a)))
    }

    fun bearing(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val y = sin((lon2 - lon1) * RAD) * cos(lat2 * RAD)
        val x = cos(lat1 * RAD) * sin(lat2 * RAD) - sin(lat1 * RAD) * cos(lat2 * RAD) * cos((lon2 - lon1) * RAD)
        return (atan2(y, x) / RAD + 360) % 360
    }

    fun angleDiff(a: Double, b: Double): Double = abs(((a - b + 540) % 360) - 180)

    /** Distance in meters from p to segment a-b, and how far along it (0..1) the closest point is. */
    fun proj(plat: Double, plon: Double, alat: Double, alon: Double, blat: Double, blon: Double): DoubleArray {
        val k = cos(plat * RAD) * 111320.0
        val kl = 110540.0
        val ax = (alon - plon) * k; val ay = (alat - plat) * kl
        val bx = (blon - plon) * k; val by = (blat - plat) * kl
        val dx = bx - ax; val dy = by - ay
        val l = dx * dx + dy * dy
        val t = if (l > 0) max(0.0, min(1.0, -(ax * dx + ay * dy) / l)) else 0.0
        val x = ax + t * dx; val y = ay + t * dy
        return doubleArrayOf(sqrt(x * x + y * y), t)
    }

    fun inPoly(lat: Double, lon: Double, poly: Array<DoubleArray>): Boolean {
        var inside = false
        var j = poly.size - 1
        for (i in poly.indices) {
            val yi = poly[i][0]; val xi = poly[i][1]; val yj = poly[j][0]; val xj = poly[j][1]
            if ((yi > lat) != (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside
            j = i
        }
        return inside
    }

    /** US-style distance text: feet under a tenth of a mile, then miles. */
    fun fmt(m: Double): String {
        val ft = m * 3.28084
        return if (ft < 528) "${(ft / 50).roundToInt() * 50} ft"
        else { val mi = m / 1609.344; if (mi < 10) String.format("%.1f mi", mi) else "${mi.roundToInt()} mi" }
    }

    fun spoken(m: Double): String {
        val ft = m * 3.28084
        if (ft < 528) return "${max(50, (ft / 50).roundToInt() * 50)} feet"
        val mi = m / 1609.344
        return when {
            mi < 0.35 -> "a quarter mile"
            mi < 0.65 -> "half a mile"
            mi < 1.1 -> "1 mile"
            mi < 10 -> String.format("%.1f miles", mi)
            else -> "${mi.roundToInt()} miles"
        }
    }
}
