package app.wundermiku.talk.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import java.net.URLEncoder
import app.wundermiku.talk.nativeapp.data.model.ColorSchemeMode
import app.wundermiku.talk.nativeapp.data.model.DEFAULT_TALK_CLOUD_URL
import app.wundermiku.talk.nativeapp.data.model.LlmProvider
import app.wundermiku.talk.nativeapp.data.model.TalkSettings
import app.wundermiku.talk.nativeapp.data.model.ThemeId
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    settings: TalkSettings,
    cloudStatus: String,
    isSyncingCloud: Boolean,
    cachedCount: Int,
    wordbookCount: Int,
    onUpdate: ((TalkSettings) -> TalkSettings) -> Unit,
    onTestCloud: (String, String) -> Unit,
    onSyncCloud: (String, String) -> Unit,
    onClose: () -> Unit
) {
    val palette = LocalTalkPalette.current
    val context = LocalContext.current
    var activeTab by remember { mutableIntStateOf(0) }
    var apiKey by remember(settings.apiKey) { mutableStateOf(settings.apiKey) }
    var baseUrl by remember(settings.baseUrl) { mutableStateOf(settings.baseUrl) }
    var model by remember(settings.model) { mutableStateOf(settings.model) }
    var cloudUrl by remember(settings.cloudRunUrl) { mutableStateOf(settings.cloudRunUrl) }
    var cloudToken by remember(settings.cloudRunToken) { mutableStateOf(settings.cloudRunToken) }
    var cloudVaultProfileId by remember(settings.cloudVaultProfileId) { mutableStateOf(settings.cloudVaultProfileId) }
    var rssUrl by remember(settings.rssFeedUrl) { mutableStateOf(settings.rssFeedUrl) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.paper)
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text("偏好与云端连接", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                Text("设置", style = MaterialTheme.typography.headlineSmall, color = palette.ink)
            }
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(palette.card)
                    .border(1.dp, palette.line, CircleShape)
                    .springPressable(onClick = onClose),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "关闭", tint = palette.ink, modifier = Modifier.size(18.dp))
            }
        }

        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(palette.card)
                .border(1.dp, palette.line, RoundedCornerShape(16.dp))
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            listOf("模型", "阅读", "外观", "云端").forEachIndexed { idx, label ->
                val active = idx == activeTab
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (active) palette.ink else palette.card)
                        .springPressable(onClick = { activeTab = idx })
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(label, style = MaterialTheme.typography.labelMedium, color = if (active) palette.paper else palette.muted)
                }
            }
        }

        Spacer(Modifier.height(18.dp))
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when (activeTab) {
                0 -> {
                    Text("协议渠道", style = MaterialTheme.typography.titleMedium, color = palette.ink)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        LlmProvider.entries.forEach { p ->
                            val active = p == settings.provider
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (active) palette.ink else palette.card)
                                    .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                                    .springPressable(onClick = {
                                        baseUrl = p.defaultBaseUrl
                                        model = p.defaultModel
                                        onUpdate { it.copy(provider = p, baseUrl = p.defaultBaseUrl, model = p.defaultModel) }
                                    })
                                    .padding(horizontal = 12.dp, vertical = 7.dp)
                            ) {
                                Text(p.label, style = MaterialTheme.typography.labelMedium, color = if (active) palette.paper else palette.ink)
                            }
                        }
                    }
                    OutlinedTextField(value = baseUrl, onValueChange = { baseUrl = it }, label = { Text("Base URL") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = model, onValueChange = { model = it }, label = { Text("Model") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        label = { Text("API Key") },
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    ActionButton("保存模型设置") {
                        onUpdate { it.copy(baseUrl = baseUrl.trim(), model = model.trim(), apiKey = apiKey.trim()) }
                    }
                }
                1 -> {
                    ToggleRow("先英后中（L2-First）", "默认隐藏中文释义，轻点显示", settings.l2First) { v ->
                        onUpdate { it.copy(l2First = v) }
                    }
                    ToggleRow("词册速刷自动发音", "切换词卡时使用原生 TTS 朗读", settings.deckAutoSpeak) { v ->
                        onUpdate { it.copy(deckAutoSpeak = v) }
                    }
                    OutlinedTextField(value = rssUrl, onValueChange = { rssUrl = it }, label = { Text("RSS 订阅地址") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    ActionButton("保存阅读偏好") {
                        onUpdate { it.copy(rssFeedUrl = rssUrl.trim()) }
                    }
                }
                2 -> {
                    Text("明暗模式", style = MaterialTheme.typography.titleMedium, color = palette.ink)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ColorSchemeMode.entries.forEach { mode ->
                            val active = mode == settings.colorScheme
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (active) palette.ink else palette.card)
                                    .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                                    .springPressable(onClick = { onUpdate { it.copy(colorScheme = mode) } })
                                    .padding(horizontal = 14.dp, vertical = 7.dp)
                            ) {
                                Text(mode.label, style = MaterialTheme.typography.labelMedium, color = if (active) palette.paper else palette.ink)
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("编辑部主题", style = MaterialTheme.typography.titleMedium, color = palette.ink)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ThemeId.entries.forEach { t ->
                            val active = t == settings.themeId
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(if (active) palette.accentFill else palette.card)
                                    .border(1.dp, palette.line, RoundedCornerShape(14.dp))
                                    .springPressable(onClick = { onUpdate { it.copy(themeId = t) } })
                                    .padding(horizontal = 16.dp, vertical = 12.dp)
                            ) {
                                Text(t.label, style = MaterialTheme.typography.bodyMedium, color = if (active) palette.onAccent else palette.ink)
                            }
                        }
                    }
                }
                3 -> {
                    Text("本地 Room SQLite 统计：缓存 $cachedCount 词 · 书册 $wordbookCount 词", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                    OutlinedTextField(
                        value = cloudUrl,
                        onValueChange = { cloudUrl = it },
                        label = { Text("Talk Cloud 地址（Cloudflare Workers）") },
                        placeholder = { Text(DEFAULT_TALK_CLOUD_URL) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    ActionButton("Google 一键登录（90 天免重登）") {
                        val base = cloudUrl.trim().trimEnd('/').ifBlank { DEFAULT_TALK_CLOUD_URL }
                        cloudUrl = base
                        onUpdate { it.copy(cloudRunUrl = base) }
                        val encodedReturn = URLEncoder.encode("talknative://oauth-callback", "UTF-8")
                        val startUrl = "$base/api/v1/auth/google/start?drive=1&return_to=$encodedReturn"
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(startUrl)))
                        }
                    }
                    OutlinedTextField(
                        value = cloudToken,
                        onValueChange = { cloudToken = it },
                        label = { Text("Google ID Token 或空间口令（≥ 8 位）") },
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = cloudVaultProfileId,
                        onValueChange = { cloudVaultProfileId = it },
                        label = { Text("云端密钥库 Profile ID（选填，手机端零明文 Key）") },
                        placeholder = { Text("例如 vp_main（留空则使用本地模型设置）") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Box(modifier = Modifier.weight(1f)) {
                            ActionButton(if (isSyncingCloud) "连接中…" else "测试连接", secondary = true) {
                                onUpdate { it.copy(cloudVaultProfileId = cloudVaultProfileId.trim()) }
                                onTestCloud(cloudUrl, cloudToken)
                            }
                        }
                        Box(modifier = Modifier.weight(1f)) {
                            ActionButton(if (isSyncingCloud) "同步中…" else "合并同步") {
                                onUpdate { it.copy(cloudVaultProfileId = cloudVaultProfileId.trim()) }
                                onSyncCloud(cloudUrl, cloudToken)
                            }
                        }
                    }
                    if (isSyncingCloud) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    }
                    if (cloudStatus.isNotBlank() || settings.lastSyncSummary.isNotBlank()) {
                        Text(cloudStatus.ifBlank { "上次同步：${settings.lastSyncSummary}" }, style = MaterialTheme.typography.bodyMedium, color = palette.accent)
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun ToggleRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val palette = LocalTalkPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(palette.card)
            .border(1.dp, palette.line, RoundedCornerShape(16.dp))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = palette.ink)
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = palette.muted)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun ActionButton(label: String, secondary: Boolean = false, onClick: () -> Unit) {
    val palette = LocalTalkPalette.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(999.dp))
            .background(if (secondary) palette.card else palette.ink)
            .border(1.dp, palette.line, RoundedCornerShape(999.dp))
            .springPressable(onClick = onClick)
            .padding(vertical = 12.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = if (secondary) palette.ink else palette.paper)
    }
}
