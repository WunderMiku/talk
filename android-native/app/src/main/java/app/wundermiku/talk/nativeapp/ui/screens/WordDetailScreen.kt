package app.wundermiku.talk.nativeapp.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.wundermiku.talk.nativeapp.data.model.SenseItem
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import app.wundermiku.talk.nativeapp.ui.theme.LetterpressHeadword
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WordDetailScreen(
    entry: WordEntry,
    isSaved: Boolean,
    l2First: Boolean,
    layerDepth: Int,
    onBack: () -> Unit,
    onSpeak: (String) -> Unit,
    onToggleSave: () -> Unit,
    onRefresh: () -> Unit,
    onOpenNested: (String) -> Unit
) {
    val palette = LocalTalkPalette.current
    var selectedPosIndex by remember(entry.word) { mutableIntStateOf(0) }
    var revealZh by remember(entry.word, l2First) { mutableStateOf(!l2First) }
    val posGroups = remember(entry) {
        if (entry.posGroups.isNotEmpty()) entry.posGroups
        else listOf(app.wundermiku.talk.nativeapp.data.model.PosGroup(entry.pos.ifBlank { "n." }, entry.senses))
    }
    val activeGroup = posGroups.getOrNull(selectedPosIndex) ?: posGroups.firstOrNull()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        // Top action bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(palette.card)
                        .border(1.dp, palette.line, CircleShape)
                        .springPressable(onClick = onBack),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "返回", tint = palette.ink, modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.width(10.dp))
                Text(
                    text = if (layerDepth > 0) "第 ${layerDepth + 1} 层" else if (entry.isChunk) "意群" else "单词",
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.muted
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(palette.card)
                        .border(1.dp, palette.line, CircleShape)
                        .springPressable(onClick = onRefresh),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "重新生成", tint = palette.ink, modifier = Modifier.size(18.dp))
                }
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(if (isSaved) palette.ink else palette.card)
                        .border(1.dp, palette.line, CircleShape)
                        .springPressable(onClick = onToggleSave),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        if (isSaved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        contentDescription = "收藏",
                        tint = if (isSaved) palette.paper else palette.ink,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }

        Spacer(Modifier.height(18.dp))

        // Pills
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            BadgePill(if (entry.isChunk) "意群" else "单词", highlighted = true)
            if (entry.level.isNotBlank()) BadgePill(entry.level)
            if (entry.register.isNotBlank()) BadgePill(entry.register)
            if (l2First) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.card)
                        .border(1.dp, palette.accent.copy(alpha = 0.5f), RoundedCornerShape(999.dp))
                        .springPressable(onClick = { revealZh = !revealZh })
                        .padding(horizontal = 9.dp, vertical = 4.dp)
                ) {
                    Text(if (revealZh) "隐藏中文" else "显示中文", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                }
            }
        }

        Spacer(Modifier.height(10.dp))

        // Signature per-letter letterpress entrance for BOTH words and multi-word chunks!
        LetterpressHeadword(
            text = entry.word,
            style = if (entry.isChunk) MaterialTheme.typography.displaySmall else MaterialTheme.typography.displayLarge,
            color = palette.ink
        )

        Spacer(Modifier.height(12.dp))

        // Phonetic & native TTS row with generous descender clearance
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (entry.phonetic.isNotBlank()) {
                Text(entry.phonetic, style = MaterialTheme.typography.bodyMedium, color = palette.muted)
            }
            if (entry.pos.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.ink)
                        .padding(horizontal = 9.dp, vertical = 3.dp)
                ) {
                    Text(entry.pos.uppercase(), style = MaterialTheme.typography.labelMedium, color = palette.paper)
                }
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                    .springPressable(onClick = { onSpeak(entry.word) })
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Icon(Icons.Rounded.VolumeUp, contentDescription = "发音", tint = palette.ink, modifier = Modifier.size(14.dp))
                Text("发音", style = MaterialTheme.typography.labelMedium, color = palette.ink)
            }
        }

        Spacer(Modifier.height(14.dp))

        if (entry.translation.isNotBlank() && revealZh) {
            Text(
                text = entry.translation,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 18.sp),
                color = palette.ink
            )
            Spacer(Modifier.height(4.dp))
        }
        if (entry.short.isNotBlank()) {
            Text(entry.short, style = MaterialTheme.typography.bodyMedium, color = palette.inkSoft)
        }
        if (entry.note.isNotBlank() && revealZh) {
            Spacer(Modifier.height(12.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.card)
                    .border(1.dp, palette.line, RoundedCornerShape(16.dp))
                    .padding(14.dp)
            ) {
                Text(entry.note, style = MaterialTheme.typography.bodyMedium, color = palette.inkSoft)
            }
        }

        // POS switcher + Senses with animated disclosure
        if (activeGroup != null && activeGroup.senses.isNotEmpty()) {
            Spacer(Modifier.height(22.dp))
            SectionHeader("01", "词义")
            if (posGroups.size > 1) {
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    posGroups.forEachIndexed { idx, grp ->
                        val active = idx == selectedPosIndex
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) palette.ink else palette.card)
                                .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                                .springPressable(onClick = { selectedPosIndex = idx })
                                .padding(horizontal = 12.dp, vertical = 5.dp)
                        ) {
                            Text(grp.pos, style = MaterialTheme.typography.labelMedium, color = if (active) palette.paper else palette.ink)
                        }
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            activeGroup.senses.forEachIndexed { idx, sense ->
                SenseCard(sense = sense, index = idx + 1, showZh = revealZh, onSpeak = onSpeak)
                Spacer(Modifier.height(8.dp))
            }
        }

        // Word Family
        if (entry.family.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            SectionHeader("02", "同根词")
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                entry.family.forEach { f ->
                    Column(
                        modifier = Modifier
                            .width(156.dp)
                            .clip(RoundedCornerShape(18.dp))
                            .background(palette.card)
                            .border(1.dp, palette.line, RoundedCornerShape(18.dp))
                            .springPressable(onClick = { onOpenNested(f.word) })
                            .padding(14.dp)
                    ) {
                        if (f.pos.isNotBlank()) BadgePill(f.pos)
                        Spacer(Modifier.height(6.dp))
                        Text(f.word, style = MaterialTheme.typography.titleMedium, color = palette.ink)
                        if (f.gloss.isNotBlank()) {
                            Spacer(Modifier.height(3.dp))
                            Text(f.gloss, style = MaterialTheme.typography.bodyMedium, color = palette.muted, maxLines = 2)
                        }
                    }
                }
            }
        }

        // Synonyms & Antonyms
        if (entry.synonyms.isNotEmpty() || entry.antonyms.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            SectionHeader("03", "近义与反义")
            Spacer(Modifier.height(10.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                entry.synonyms.forEach { rel ->
                    RelationChip(label = "≈ ${rel.word}", gloss = rel.gloss) { onOpenNested(rel.word) }
                }
                entry.antonyms.forEach { rel ->
                    RelationChip(label = "≠ ${rel.word}", gloss = rel.gloss, isAntonym = true) { onOpenNested(rel.word) }
                }
            }
        }

        // Examples
        if (entry.examples.isNotEmpty()) {
            Spacer(Modifier.height(20.dp))
            SectionHeader("04", "例句")
            Spacer(Modifier.height(10.dp))
            entry.examples.forEach { ex ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(palette.card)
                        .border(1.dp, palette.line, RoundedCornerShape(18.dp))
                        .padding(15.dp)
                ) {
                    Text(ex.en, style = MaterialTheme.typography.bodyLarge, color = palette.ink)
                    if (ex.zh.isNotBlank() && revealZh) {
                        Spacer(Modifier.height(5.dp))
                        Text(ex.zh, style = MaterialTheme.typography.bodyMedium, color = palette.muted)
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(palette.paper)
                            .springPressable(onClick = { onSpeak(ex.en) })
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(Icons.Rounded.VolumeUp, contentDescription = "朗读例句", tint = palette.ink, modifier = Modifier.size(13.dp))
                        Text("朗读", style = MaterialTheme.typography.labelMedium, color = palette.ink)
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
        }

        // Collocations
        if (entry.collocations.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            SectionHeader("05", "常见搭配")
            Spacer(Modifier.height(10.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                entry.collocations.forEach { col ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(palette.card)
                            .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                            .springPressable(onClick = { onOpenNested(col) })
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(col, style = MaterialTheme.typography.bodyMedium, color = palette.ink)
                    }
                }
            }
        }

        // Etymology
        entry.origin?.let { origin ->
            if (origin.story.isNotBlank() || origin.stages.isNotEmpty()) {
                Spacer(Modifier.height(20.dp))
                SectionHeader("06", "词源演变")
                Spacer(Modifier.height(10.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(palette.card)
                        .border(1.dp, palette.line, RoundedCornerShape(20.dp))
                        .padding(16.dp)
                ) {
                    if (origin.root.isNotBlank()) {
                        Text(origin.root, style = MaterialTheme.typography.labelMedium, color = palette.accent)
                        Spacer(Modifier.height(6.dp))
                    }
                    if (origin.story.isNotBlank()) {
                        Text(origin.story, style = MaterialTheme.typography.bodyMedium, color = palette.inkSoft)
                    }
                    origin.stages.forEach { st ->
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(st.whenLabel, style = MaterialTheme.typography.labelMedium, color = palette.muted, modifier = Modifier.width(64.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(st.label, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = palette.ink)
                                Text(st.text, style = MaterialTheme.typography.bodyMedium, color = palette.muted)
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(28.dp))
    }
}

@Composable
private fun SenseCard(sense: SenseItem, index: Int, showZh: Boolean, onSpeak: (String) -> Unit) {
    val palette = LocalTalkPalette.current
    var expanded by remember(sense.en, sense.zh) { mutableStateOf(index == 1) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(palette.card)
            .border(1.dp, palette.line, RoundedCornerShape(18.dp))
            .springPressable(pressedScale = 0.99f, onClick = { if (sense.example != null) expanded = !expanded })
            .padding(15.dp)
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(index.toString().padStart(2, '0'), style = MaterialTheme.typography.labelMedium, color = palette.muted)
            Column(modifier = Modifier.weight(1f)) {
                if (sense.zh.isNotBlank() && showZh) {
                    Text(sense.zh, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = palette.ink)
                    Spacer(Modifier.height(2.dp))
                }
                if (sense.en.isNotBlank()) {
                    Text(sense.en, style = MaterialTheme.typography.bodyMedium, color = palette.inkSoft)
                }
                if (sense.tag.isNotBlank()) {
                    Spacer(Modifier.height(6.dp))
                    BadgePill(sense.tag)
                }
            }
        }
        AnimatedVisibility(
            visible = expanded && sense.example != null,
            enter = expandVertically(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
            exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 480f)) + fadeOut()
        ) {
            sense.example?.let { ex ->
                Column(
                    modifier = Modifier
                        .padding(top = 10.dp, start = 24.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.paper)
                        .springPressable(onClick = { onSpeak(ex.en) })
                        .padding(12.dp)
                ) {
                    Text(ex.en, style = MaterialTheme.typography.bodyMedium.copy(fontStyle = FontStyle.Italic), color = palette.ink)
                    if (ex.zh.isNotBlank() && showZh) {
                        Spacer(Modifier.height(3.dp))
                        Text(ex.zh, style = MaterialTheme.typography.bodyMedium, color = palette.muted)
                    }
                }
            }
        }
    }
}

@Composable
private fun RelationChip(label: String, gloss: String, isAntonym: Boolean = false, onClick: () -> Unit) {
    val palette = LocalTalkPalette.current
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (isAntonym) palette.coral.copy(alpha = 0.12f) else palette.accentFill.copy(alpha = 0.22f))
            .springPressable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = palette.ink)
        if (gloss.isNotBlank()) {
            Text(gloss, style = MaterialTheme.typography.labelMedium, color = palette.muted)
        }
    }
}

@Composable
fun SectionHeader(index: String, title: String) {
    val palette = LocalTalkPalette.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(6.dp))
                .background(palette.card)
                .border(1.dp, palette.line, RoundedCornerShape(6.dp))
                .padding(horizontal = 6.dp, vertical = 2.dp)
        ) {
            Text(index, style = MaterialTheme.typography.labelMedium, color = palette.muted)
        }
        Spacer(Modifier.width(8.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, color = palette.ink)
        Spacer(Modifier.width(10.dp))
        Box(modifier = Modifier.weight(1f).height(1.dp).background(palette.line))
    }
}

@Composable
fun BadgePill(text: String, highlighted: Boolean = false) {
    val palette = LocalTalkPalette.current
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (highlighted) palette.accentFill else palette.paper)
            .border(1.dp, palette.line, RoundedCornerShape(999.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelMedium,
            color = if (highlighted) palette.onAccent else palette.muted
        )
    }
}
