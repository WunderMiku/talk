package app.wundermiku.talk.nativeapp.platform

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * Lazy-initialized Android TextToSpeech manager.
 * Never blocks MainActivity.onCreate() and cancels cleanly on rapid deck swipes.
 */
class NativeTtsManager(private val context: Context) {
    @Volatile
    private var tts: TextToSpeech? = null
    @Volatile
    private var ready = false
    private var pendingText: String? = null

    fun speak(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        val instance = tts
        if (instance == null) {
            pendingText = clean
            tts = TextToSpeech(context.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    tts?.language = Locale.US
                    ready = true
                    val queued = pendingText
                    pendingText = null
                    if (!queued.isNullOrBlank()) {
                        tts?.speak(queued, TextToSpeech.QUEUE_FLUSH, null, "talk_${System.nanoTime()}")
                    }
                }
            }
            return
        }
        if (ready) {
            instance.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "talk_${System.nanoTime()}")
        } else {
            pendingText = clean
        }
    }

    fun stop() {
        pendingText = null
        runCatching { tts?.stop() }
    }

    fun shutdown() {
        pendingText = null
        ready = false
        runCatching {
            tts?.stop()
            tts?.shutdown()
        }
        tts = null
    }
}
