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
        if (data.host == "oauth-callback") {
            val fragment = data.fragment.orEmpty()
            val params = fragment.split("&").mapNotNull { part ->
                val idx = part.indexOf('=')
                if (idx <= 0) null
                else java.net.URLDecoder.decode(part.substring(0, idx), "UTF-8") to
                    java.net.URLDecoder.decode(part.substring(idx + 1), "UTF-8")
            }.toMap()
            viewModel.applyOAuthSession(
                sessionToken = params["talk_session"].orEmpty(),
                cloudUrl = params["talk_cloud_url"].orEmpty(),
                email = params["talk_email"].orEmpty(),
                hasDriveRefresh = params["talk_drive"] == "1",
                error = params["talk_auth_error"].orEmpty()
            )
            return
        }
        val q = data.getQueryParameter("q")?.trim().orEmpty()
        if (q.isNotEmpty()) {
            viewModel.lookup(q)
        }
    }
}
