package com.deezi.streetradar.core

import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object Http {
    // Identifies the app to the free OpenStreetMap services, as their usage rules ask.
    private const val UA = "DeeziStreetRadar-Android/1.0 (github.com/deezi74/Deezi-Street-Radar)"

    fun get(url: String, timeoutMs: Int = 12000): String = open(url, timeoutMs, null)

    fun postForm(url: String, form: Map<String, String>, timeoutMs: Int = 30000): String {
        val body = form.entries.joinToString("&") { it.key + "=" + URLEncoder.encode(it.value, "UTF-8") }
        return open(url, timeoutMs, body)
    }

    fun postJson(url: String, json: String, timeoutMs: Int = 15000): String = open(url, timeoutMs, json, "application/json")

    fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

    private fun open(url: String, timeoutMs: Int, body: String?, type: String = "application/x-www-form-urlencoded"): String {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = timeoutMs
            c.readTimeout = timeoutMs
            c.setRequestProperty("User-Agent", UA)
            c.setRequestProperty("Accept", "application/json")
            if (body != null) {
                c.requestMethod = "POST"
                c.doOutput = true
                c.setRequestProperty("Content-Type", type)
                c.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = c.responseCode
            if (code !in 200..299) throw RuntimeException("HTTP $code")
            val out = ByteArrayOutputStream()
            c.inputStream.use { it.copyTo(out) }
            return out.toString("UTF-8")
        } finally {
            c.disconnect()
        }
    }
}
