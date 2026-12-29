package app.wundermiku.talk.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@Composable
fun TranslatorScreen(
    output: String,
    isTranslating: Boolean,
    onTranslate: (String, String) -> Unit
) {
    val palette = LocalTalkPalette.current
    var input by remember { mutableStateOf("") }
    var style by remember { mutableStateOf("自然") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Text("多风格流式翻译", style = MaterialTheme.typography.labelMedium, color = palette.muted)
        Text("翻译", style = MaterialTheme.typography.headlineSmall, color = palette.ink)
        Spacer(Modifier.height(14.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("自然", "学术", "报刊", "口语").forEach { item ->
                val active = item == style
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (active) palette.ink else palette.card)
                        .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                        .springPressable(onClick = { style = item })
                        .padding(horizontal = 14.dp, vertical = 7.dp)
                ) {
                    Text(item, style = MaterialTheme.typography.labelMedium, color = if (active) palette.paper else palette.ink)
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = input,
            onValueChange = { input = it },
            placeholder = { Text("输入英文或中文段落…") },
            modifier = Modifier.fillMaxWidth().height(148.dp),
            shape = RoundedCornerShape(20.dp)
        )
        Spacer(Modifier.height(12.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(999.dp))
                .background(palette.accentFill)
                .springPressable(enabled = !isTranslating && input.isNotBlank(), onClick = { onTranslate(input, style) })
                .padding(vertical = 13.dp),
            contentAlignment = Alignment.Center
        ) {
            if (isTranslating) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), color = palette.onAccent, strokeWidth = 2.dp)
            } else {
                Text("开始翻译", style = MaterialTheme.typography.titleMedium, color = palette.onAccent)
            }
        }

        if (output.isNotBlank()) {
            Spacer(Modifier.height(18.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(22.dp))
                    .padding(18.dp)
            ) {
                Text("译文 · $style", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                Spacer(Modifier.height(8.dp))
                Text(output, style = MaterialTheme.typography.bodyLarge, color = palette.ink)
            }
        }
    }
}
