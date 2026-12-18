package com.deezi.streetradar.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Spoken turns and camera alerts, played as navigation guidance so the car lowers the music. */
object Voice {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var am: AudioManager? = null
    private var focus: AudioFocusRequest? = null
    private val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()

    fun init(ctx: Context) {
        if (tts != null) return
        val app = ctx.applicationContext
        am = app.getSystemService(AudioManager::class.java)
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attrs).build()
        tts = TextToSpeech(app) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale.US
                tts?.setAudioAttributes(attrs)
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(id: String?) {}
                    override fun onDone(id: String?) { release() }
                    @Deprecated("Deprecated in Java")
                    override fun onError(id: String?) { release() }
                })
                ready = true
            }
        }
    }

    private fun release() { focus?.let { am?.abandonAudioFocusRequest(it) } }

    fun say(text: String, flush: Boolean = false) {
        if (!Prefs.voice || !ready) return
        focus?.let { am?.requestAudioFocus(it) }
        tts?.speak(text, if (flush) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "sr" + System.nanoTime())
    }

    fun stop() { tts?.stop(); release() }
}
