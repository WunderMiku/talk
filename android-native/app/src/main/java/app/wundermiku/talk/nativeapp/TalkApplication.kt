package app.wundermiku.talk.nativeapp

import android.app.Application
import app.wundermiku.talk.nativeapp.data.repository.TalkRepository
import app.wundermiku.talk.nativeapp.platform.NativeTtsManager

class TalkApplication : Application() {
    lateinit var repository: TalkRepository
        private set
    lateinit var tts: NativeTtsManager
        private set

    override fun onCreate() {
        super.onCreate()
        repository = TalkRepository(this)
        tts = NativeTtsManager(this)
    }

    override fun onTerminate() {
        tts.shutdown()
        super.onTerminate()
    }
}
