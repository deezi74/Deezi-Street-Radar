package com.deezi.streetradar

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView

/**
 * The phone side: the full Street Radar web app (same as the website), plus a Car button that
 * explains how to turn it on in Android Auto. The car screen itself is drawn by the car/ code.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var geoCallback: GeolocationPermissions.Callback? = null
    private var geoOrigin: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))

        val car = Button(this)
        car.text = "Car"
        car.alpha = 0.85f
        car.setOnClickListener { showCarHelp() }
        root.addView(car, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_VERTICAL or Gravity.START).apply { setMargins(8, 8, 8, 8) })
        setContentView(root)

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url
                if (u.host == SITE_HOST) return false
                // other sites (directions, sources) open in the browser
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (_: Exception) {}
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if (hasLocation()) callback.invoke(origin, true, true)
                else { geoOrigin = origin; geoCallback = callback; askPermissions() }
            }
        }
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(SITE)

        if (!hasLocation()) askPermissions()
        val sp = getSharedPreferences("street_radar", MODE_PRIVATE)
        if (!sp.getBoolean("carHelpShown", false)) {
            sp.edit().putBoolean("carHelpShown", true).apply()
            web.postDelayed({ showCarHelp() }, 1500)
        }
    }

    private fun hasLocation() = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun askPermissions() {
        val list = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 33) list.add(Manifest.permission.POST_NOTIFICATIONS)
        requestPermissions(list.toTypedArray(), 7)
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, perms, results)
        geoCallback?.invoke(geoOrigin, hasLocation(), true)
        geoCallback = null
    }

    private fun showCarHelp() {
        val t = TextView(this)
        t.setPadding(48, 32, 48, 16)
        t.textSize = 15f
        t.text = """
            Street Radar shows on your car screen when you plug in. Because this app was installed by hand (not from the Play Store), Android Auto hides it until you turn on one setting, once:

            1. On this phone open Settings, search "Android Auto" and open it.
            2. Scroll down and tap "Version" 10 times, then tap OK to turn on developer settings.
            3. Tap the 3-dot menu (top right) > Developer settings.
            4. Turn on "Unknown sources".
            5. Plug into the car. Street Radar is in the car's app list (you can drag it to the front with "Customize launcher" in Android Auto settings).

            Location must be allowed for this app ("Allow all the time" is not needed).
        """.trimIndent()
        AlertDialog.Builder(this)
            .setTitle("Use it in your car")
            .setView(t)
            .setPositiveButton("Open Android Auto") { _, _ -> openAndroidAuto() }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun openAndroidAuto() {
        val pkg = "com.google.android.projection.gearhead"
        val launch = packageManager.getLaunchIntentForPackage(pkg)
        try {
            if (launch != null) startActivity(launch)
            else startActivity(Intent(android.provider.Settings.ACTION_SETTINGS))
        } catch (_: Exception) {
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg"))) } catch (_: Exception) {}
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { web.onPause(); super.onPause() }
    override fun onDestroy() { web.destroy(); super.onDestroy() }

    companion object {
        const val SITE = "https://deezi74.github.io/Deezi-Street-Radar/"
        const val SITE_HOST = "deezi74.github.io"
    }
}
