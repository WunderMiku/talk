package app.wundermiku.talk.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowOutward
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.wundermiku.talk.nativeapp.data.local.HistoryEntity
import app.wundermiku.talk.nativeapp.data.model.DailyWordPick
import app.wundermiku.talk.nativeapp.data.model.RssArticle
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@Composable
fun HomeScreen(
    dailyWord: DailyWordPick,
    recentHistory: List<HistoryEntity>,
    pinnedArticle: RssArticle?,
    isLookingUp: Boolean,
    onSearch: (String) -> Unit,
    onSpeak: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onOpenArticle: (RssArticle) -> Unit
) {
    val palette = LocalTalkPalette.current
    var query by remember { mutableStateOf("") }
    var selectedMode by remember { mutableStateOf("自动") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        // Editorial masthead
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "talk",
                    style = MaterialTheme.typography.headlineSmall.copy(
                        fontSize = 26.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = (-1).sp
                    ),
                    color = palette.ink
                )
                Box(
                    modifier = Modifier
                        .padding(start = 2.dp, bottom = 5.dp)
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(palette.coral)
                )
            }
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(palette.card)
                    .border(1.dp, palette.line, CircleShape)
                    .springPressable(onClick = onOpenSettings),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Rounded.Settings, contentDescription = "设置", tint = palette.ink, modifier = Modifier.size(20.dp))
            }
        }

        Spacer(Modifier.height(22.dp))
        Text(
            text = "● 英语 · 在语境中理解",
            style = MaterialTheme.typography.labelMedium,
            color = palette.coral
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "把词，看透。",
            style = MaterialTheme.typography.displayLarge,
            color = palette.ink
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = "不只告诉你词义，更让你看见一个词怎么活。",
            style = MaterialTheme.typography.bodyMedium,
            color = palette.muted
        )

        Spacer(Modifier.height(20.dp))

        // Search Composer Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(palette.card)
                .border(1.dp, palette.line, RoundedCornerShape(24.dp))
                .padding(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("查一查", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("自动", "单词", "意群").forEach { mode ->
                        val active = mode == selectedMode
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) palette.ink else palette.paper)
                                .springPressable(onClick = { selectedMode = mode })
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = mode,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (active) palette.paper else palette.muted
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(
                            text = "输入单词、短语或意群…",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Normal),
                            color = palette.muted
                        )
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.titleMedium.copy(color = palette.ink),
                        cursorBrush = SolidColor(palette.accent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = {
                            if (query.isNotBlank()) {
                                val target = query
                                query = ""
                                onSearch(target)
                            }
                        }),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Spacer(Modifier.width(12.dp))
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(CircleShape)
                        .background(palette.accentFill)
                        .springPressable(enabled = !isLookingUp, onClick = {
                            if (query.isNotBlank()) {
                                val target = query
                                query = ""
                                onSearch(target)
                            }
                        }),
                    contentAlignment = Alignment.Center
                ) {
                    if (isLookingUp) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), color = palette.onAccent, strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Rounded.ArrowOutward, contentDescription = "查询", tint = palette.onAccent)
                    }
                }
            }
        }

        if (recentHistory.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("最近", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                recentHistory.take(8).forEach { h ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(palette.card)
                            .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                            .springPressable(onClick = { onSearch(h.query) })
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = h.query,
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(22.dp))

        // Daily Word Editorial Dark Card with dynamic first-letter watermark
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            Column {
                Text("每天一个小仪式", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                Text("今日一词", style = MaterialTheme.typography.headlineSmall, color = palette.ink)
            }
            Text("N° ${dailyWord.dayOfYear}", style = MaterialTheme.typography.labelMedium, color = palette.muted)
        }
        Spacer(Modifier.height(10.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(26.dp))
                .background(palette.dailyBg)
                .springPressable(pressedScale = 0.985f, onClick = { onSearch(dailyWord.word) })
                .padding(22.dp)
        ) {
            Text(
                text = dailyWord.word.firstOrNull()?.uppercaseChar()?.toString() ?: "T",
                color = palette.dailyAccent.copy(alpha = 0.08f),
                fontSize = 148.sp,
                fontWeight = FontWeight.Black,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = 12.dp, y = 26.dp)
            )
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = dailyWord.festivalBadge ?: "${dailyWord.dayOfYear} · 精选非贬义词",
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.dailyInk.copy(alpha = 0.65f)
                    )
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(palette.dailyInk.copy(alpha = 0.12f))
                            .springPressable(onClick = { onSpeak(dailyWord.word) }),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Rounded.VolumeUp, contentDescription = "朗读", tint = palette.dailyAccent, modifier = Modifier.size(16.dp))
                    }
                }
                Spacer(Modifier.height(14.dp))
                Text(
                    text = dailyWord.word,
                    style = MaterialTheme.typography.displaySmall.copy(fontSize = 36.sp),
                    color = palette.dailyAccent
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "${dailyWord.phonetic}  ·  ${dailyWord.pos}",
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.dailyInk.copy(alpha = 0.68f)
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = dailyWord.translation,
                    style = MaterialTheme.typography.bodyLarge,
                    color = palette.dailyInk
                )
            }
        }

        if (pinnedArticle != null) {
            Spacer(Modifier.height(22.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(22.dp))
                    .springPressable(onClick = { onOpenArticle(pinnedArticle) })
                    .padding(18.dp)
            ) {
                Text(
                    text = "RSS · ${pinnedArticle.feedTitle.ifBlank { "订阅来信" }}",
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.accent
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = pinnedArticle.title,
                    style = MaterialTheme.typography.headlineSmall.copy(fontSize = 19.sp),
                    color = palette.ink
                )
                if (pinnedArticle.author.isNotBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "By ${pinnedArticle.author}",
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.muted
                    )
                }
                if (pinnedArticle.summary.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = pinnedArticle.summary,
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.inkSoft,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        Spacer(Modifier.height(28.dp))
    }
}
