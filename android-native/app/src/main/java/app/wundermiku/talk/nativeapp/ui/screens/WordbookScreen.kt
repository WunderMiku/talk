package app.wundermiku.talk.nativeapp.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Swipe
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.dp
import app.wundermiku.talk.nativeapp.data.model.WordbookItem
import app.wundermiku.talk.nativeapp.ui.theme.LetterpressHeadword
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.TalkMotion
import app.wundermiku.talk.nativeapp.ui.theme.WordbookSwipePhysics
import app.wundermiku.talk.nativeapp.ui.theme.springPressable
import kotlinx.coroutines.launch

@Composable
fun WordbookScreen(
    items: List<WordbookItem>,
    onOpenDeck: (Int) -> Unit,
    onLookup: (String) -> Unit
) {
    val palette = LocalTalkPalette.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text("密集书库", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                Text("词汇书册", style = MaterialTheme.typography.headlineSmall, color = palette.ink)
            }
            if (items.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.accentFill)
                        .springPressable(onClick = { onOpenDeck(0) })
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Rounded.Swipe, contentDescription = "速刷", tint = palette.onAccent, modifier = Modifier.size(16.dp))
                    Text("开始速刷 (${items.size})", style = MaterialTheme.typography.labelMedium, color = palette.onAccent)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        if (items.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("尚未收藏词条，查词时点击右上角书签即可加入。", style = MaterialTheme.typography.bodyMedium, color = palette.muted)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                itemsIndexed(items, key = { _, item -> item.term.lowercase() }) { index, item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(palette.card)
                            .border(1.dp, palette.line, RoundedCornerShape(18.dp))
                            .springPressable(onClick = { onOpenDeck(index) })
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.term, style = MaterialTheme.typography.titleMedium, color = palette.ink)
                            if (item.gloss.isNotBlank()) {
                                Spacer(Modifier.height(3.dp))
                                Text(item.gloss, style = MaterialTheme.typography.bodyMedium, color = palette.muted, maxLines = 1)
                            }
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(palette.paper)
                                .springPressable(onClick = { onLookup(item.term) })
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text("详情", style = MaterialTheme.typography.labelMedium, color = palette.inkSoft)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun WordbookSwipeDeckScreen(
    items: List<WordbookItem>,
    currentIndex: Int,
    onStep: (Int) -> Unit,
    onSpeak: (String) -> Unit,
    onOpenDetail: (String) -> Unit,
    onClose: () -> Unit
) {
    val palette = LocalTalkPalette.current
    val scope = rememberCoroutineScope()
    val offsetX = remember(currentIndex) { Animatable(0f) }
    val item = items.getOrNull(currentIndex) ?: return
    val hasPrev = currentIndex > 0
    val hasNext = currentIndex < items.lastIndex

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(palette.card)
                    .border(1.dp, palette.line, CircleShape)
                    .springPressable(onClick = onClose),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "返回", tint = palette.ink, modifier = Modifier.size(18.dp))
            }
            Text(
                text = "速刷 · ${currentIndex + 1} / ${items.size}",
                style = MaterialTheme.typography.labelMedium,
                color = palette.muted
            )
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(palette.card)
                    .border(1.dp, palette.line, CircleShape)
                    .springPressable(onClick = { onSpeak(item.term) }),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Rounded.VolumeUp, contentDescription = "朗读", tint = palette.ink, modifier = Modifier.size(18.dp))
            }
        }

        Spacer(Modifier.height(26.dp))

        // 120Hz graphicsLayer swipe deck with non-linear resistance & boundary rubber-band bounce
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .pointerInput(currentIndex, hasPrev, hasNext) {
                    val velocityTracker = VelocityTracker()
                    var rawDx = 0f
                    detectHorizontalDragGestures(
                        onDragStart = {
                            rawDx = 0f
                            velocityTracker.resetTracking()
                        },
                        onHorizontalDrag = { change, dragAmount ->
                            change.consume()
                            rawDx += dragAmount
                            velocityTracker.addPosition(change.uptimeMillis, change.position)
                            val neighborExists = if (rawDx < 0f) hasNext else hasPrev
                            val visualDx = WordbookSwipePhysics.dampedOffset(rawDx, neighborExists)
                            scope.launch { offsetX.snapTo(visualDx) }
                        },
                        onDragEnd = {
                            val vx = velocityTracker.calculateVelocity().x
                            val dir = WordbookSwipePhysics.resolveSwipe(rawDx, vx, hasPrev, hasNext)
                            if (dir != 0) {
                                onStep(currentIndex + dir)
                            } else {
                                scope.launch {
                                    offsetX.animateTo(0f, TalkMotion.EdgeReboundSpring)
                                }
                            }
                        },
                        onDragCancel = {
                            scope.launch {
                                offsetX.animateTo(0f, TalkMotion.EdgeReboundSpring)
                            }
                        }
                    )
                },
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        translationX = offsetX.value
                        rotationZ = (offsetX.value / 1100f) * 5f
                        alpha = (1f - (kotlin.math.abs(offsetX.value) / 1400f)).coerceIn(0.65f, 1f)
                    }
                    .clip(RoundedCornerShape(30.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(30.dp))
                    .padding(28.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp)
            ) {
                Text("左右滑动切词 · 边界弹性回弹", style = MaterialTheme.typography.labelMedium, color = palette.muted)
                LetterpressHeadword(
                    text = item.term,
                    style = MaterialTheme.typography.displayLarge,
                    color = palette.ink
                )
                if (item.gloss.isNotBlank()) {
                    Text(item.gloss, style = MaterialTheme.typography.bodyLarge, color = palette.inkSoft)
                }
                Spacer(Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.ink)
                        .springPressable(onClick = { onOpenDetail(item.term) })
                        .padding(horizontal = 18.dp, vertical = 10.dp)
                ) {
                    Text("查看完整词卡", style = MaterialTheme.typography.labelMedium, color = palette.paper)
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = if (hasPrev) "← 上一词" else "已是第一词",
                style = MaterialTheme.typography.labelMedium,
                color = if (hasPrev) palette.inkSoft else palette.muted
            )
            Text(
                text = if (hasNext) "下一词 →" else "已是最后一词",
                style = MaterialTheme.typography.labelMedium,
                color = if (hasNext) palette.inkSoft else palette.muted
            )
        }
        Spacer(Modifier.height(12.dp))
    }
}
