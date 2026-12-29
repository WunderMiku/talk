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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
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
import androidx.compose.ui.unit.dp
import app.wundermiku.talk.nativeapp.data.model.RssArticle
import app.wundermiku.talk.nativeapp.ui.ReaderDocState
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReaderScreen(
    doc: ReaderDocState,
    rssArticles: List<RssArticle>,
    isLoadingRss: Boolean,
    rssError: String?,
    onRefreshRss: () -> Unit,
    onOpenArticle: (RssArticle) -> Unit,
    onTapWord: (String) -> Unit
) {
    val palette = LocalTalkPalette.current
    var showRssDrawer by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text("点击任意英文词即刻查词", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                Text("精读", style = MaterialTheme.typography.headlineSmall, color = palette.ink)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.card)
                        .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                        .springPressable(onClick = {
                            showRssDrawer = !showRssDrawer
                            if (showRssDrawer && rssArticles.isEmpty()) onRefreshRss()
                        })
                        .padding(horizontal = 12.dp, vertical = 7.dp)
                ) {
                    Text(if (showRssDrawer) "收起 RSS" else "RSS 订阅 (${rssArticles.size})", style = MaterialTheme.typography.labelMedium, color = palette.ink)
                }
            }
        }

        if (showRssDrawer) {
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(20.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("订阅文章（经 Talk Cloud 正文抓取）", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(palette.paper)
                            .springPressable(onClick = onRefreshRss)
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        if (isLoadingRss) {
                            CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Rounded.Refresh, contentDescription = "刷新", modifier = Modifier.size(14.dp), tint = palette.ink)
                        }
                    }
                }
                if (rssError != null) {
                    Text(rssError, style = MaterialTheme.typography.bodyMedium, color = palette.coral)
                }
                rssArticles.take(12).forEach { art ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.paper)
                            .springPressable(onClick = {
                                showRssDrawer = false
                                onOpenArticle(art)
                            })
                            .padding(12.dp)
                    ) {
                        Text(art.title, style = MaterialTheme.typography.bodyLarge, color = palette.ink)
                        if (art.author.isNotBlank()) {
                            Text(art.author, style = MaterialTheme.typography.labelMedium, color = palette.muted)
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(18.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(palette.card)
                .border(1.dp, palette.line, RoundedCornerShape(24.dp))
                .padding(20.dp)
        ) {
            Text(doc.author, style = MaterialTheme.typography.labelMedium, color = palette.accent)
            Spacer(Modifier.height(6.dp))
            Text(doc.title, style = MaterialTheme.typography.headlineSmall, color = palette.ink)
            if (doc.isLoadingFull) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = palette.accent)
                    Text("正在抓取网页全文正文…", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                }
            }
            Spacer(Modifier.height(16.dp))
            doc.body.split(Regex("\n\n+")).forEach { para ->
                val tokens = remember(para) { para.trim().split(Regex("\\s+")).filter { it.isNotEmpty() } }
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                    modifier = Modifier.padding(bottom = 14.dp)
                ) {
                    tokens.forEach { tok ->
                        Text(
                            text = tok,
                            style = MaterialTheme.typography.bodyLarge,
                            color = palette.inkSoft,
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .springPressable(pressedScale = 0.94f, onClick = { onTapWord(tok) })
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(28.dp))
    }
}
