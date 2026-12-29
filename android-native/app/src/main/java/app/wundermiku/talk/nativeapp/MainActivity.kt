package app.wundermiku.talk.nativeapp

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import app.wundermiku.talk.nativeapp.ui.TalkApp
import app.wundermiku.talk.nativeapp.ui.TalkViewModel

class MainActivity : ComponentActivity() {
    private val viewModel: TalkViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        handleDeepLink(intent)
        setContent {
            TalkApp(vm = viewModel)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "talknative") return
        val q = data.getQueryParameter("q")?.trim().orEmpty()
        if (q.isNotEmpty()) {
            viewModel.lookup(q)
        }
    }
}
