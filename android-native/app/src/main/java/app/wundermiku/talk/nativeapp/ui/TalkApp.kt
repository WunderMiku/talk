package app.wundermiku.talk.nativeapp.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.wundermiku.talk.nativeapp.ui.screens.HomeScreen
import app.wundermiku.talk.nativeapp.ui.screens.ReaderScreen
import app.wundermiku.talk.nativeapp.ui.screens.SettingsScreen
import app.wundermiku.talk.nativeapp.ui.screens.TranslatorScreen
import app.wundermiku.talk.nativeapp.ui.screens.WordDetailScreen
import app.wundermiku.talk.nativeapp.ui.screens.WordbookScreen
import app.wundermiku.talk.nativeapp.ui.screens.WordbookSwipeDeckScreen
import app.wundermiku.talk.nativeapp.ui.theme.LocalTalkPalette
import app.wundermiku.talk.nativeapp.ui.theme.TalkTheme
import app.wundermiku.talk.nativeapp.ui.theme.springPressable

@Composable
fun TalkApp(vm: TalkViewModel) {
    val settings by vm.settings.collectAsStateWithLifecycle()
    val ui by vm.ui.collectAsStateWithLifecycle()
    val dailyWord by vm.dailyWord.collectAsStateWithLifecycle()
    val recentHistory by vm.recentHistory.collectAsStateWithLifecycle()
    val wordbookItems by vm.wordbookItems.collectAsStateWithLifecycle()
    val cachedEntries by vm.cachedEntries.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(ui.toastMessage) {
        val msg = ui.toastMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        vm.clearToast()
    }

    val canInterceptBack = ui.quickLookupWord != null || ui.showSettings || ui.deckIndex != null || ui.activeEntry != null || ui.activeTab != MainTab.DICT
    BackHandler(enabled = canInterceptBack) {
        vm.popBack()
    }

    TalkTheme(themeId = settings.themeId, colorSchemeMode = settings.colorScheme) {
        val palette = LocalTalkPalette.current
        Scaffold(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.paper),
            containerColor = palette.paper,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                if (!ui.showSettings && ui.deckIndex == null) {
                    BottomDock(
                        activeTab = ui.activeTab,
                        onSelect = vm::selectTab
                    )
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .padding(bottom = innerPadding.calculateBottomPadding())
            ) {
                val screenKey = when {
                    ui.deckIndex != null -> "deck_${ui.deckIndex}"
                    ui.activeEntry != null && ui.activeTab == MainTab.DICT -> "entry_${ui.activeEntry?.word}_${ui.entryStack.size}"
                    else -> "tab_${ui.activeTab.name}"
                }

                AnimatedContent(
                    targetState = screenKey,
                    transitionSpec = {
                        if (targetState.startsWith("entry_") || targetState.startsWith("deck_")) {
                            (slideInHorizontally(tween(260)) { it / 4 } + fadeIn(tween(220))) togetherWith
                                (slideOutHorizontally(tween(220)) { -it / 6 } + fadeOut(tween(180)))
                        } else {
                            fadeIn(tween(190)) togetherWith fadeOut(tween(150))
                        }
                    },
                    label = "talk_nav"
                ) { _ ->
                    when {
                        ui.deckIndex != null -> WordbookSwipeDeckScreen(
                            items = wordbookItems,
                            currentIndex = ui.deckIndex ?: 0,
                            onStep = vm::stepWordbookDeck,
                            onSpeak = vm::speak,
                            onOpenDetail = { term -> vm.lookup(term) },
                            onClose = { vm.popBack() }
                        )
                        ui.activeTab == MainTab.DICT && ui.activeEntry != null -> {
                            val entry = ui.activeEntry!!
                            val isSaved = wordbookItems.any { it.term.equals(entry.word, ignoreCase = true) }
                            WordDetailScreen(
                                entry = entry,
                                isSaved = isSaved,
                                l2First = settings.l2First,
                                layerDepth = ui.entryStack.size,
                                onBack = { vm.popBack() },
                                onSpeak = vm::speak,
                                onToggleSave = { vm.toggleBookmark(entry) },
                                onRefresh = { vm.lookup(entry.word, forceRefresh = true) },
                                onOpenNested = { next -> vm.lookup(next, pushNested = true) }
                            )
                        }
                        ui.activeTab == MainTab.DICT -> HomeScreen(
                            dailyWord = dailyWord,
                            recentHistory = recentHistory,
                            pinnedArticle = ui.rssArticles.firstOrNull(),
                            isLookingUp = ui.isLookingUp,
                            onSearch = { q -> vm.lookup(q) },
                            onSpeak = vm::speak,
                            onOpenSettings = { vm.openSettings(true) },
                            onOpenArticle = vm::openRssArticleInReader
                        )
                        ui.activeTab == MainTab.TRANSLATE -> TranslatorScreen(
                            output = ui.translationOutput,
                            isTranslating = ui.isTranslating,
                            onTranslate = vm::translate
                        )
                        ui.activeTab == MainTab.READER -> ReaderScreen(
                            doc = ui.readerDoc,
                            rssArticles = ui.rssArticles,
                            isLoadingRss = ui.isLoadingRss,
                            rssError = ui.rssError,
                            onRefreshRss = vm::refreshRss,
                            onOpenArticle = vm::openRssArticleInReader,
                            onTapWord = vm::quickLookupInReader
                        )
                        ui.activeTab == MainTab.WORDBOOK -> WordbookScreen(
                            items = wordbookItems,
                            onOpenDeck = vm::openWordbookDeck,
                            onLookup = { term -> vm.lookup(term) }
                        )
                    }
                }

                // Native full-screen slide-up Settings sheet
                AnimatedVisibility(
                    visible = ui.showSettings,
                    enter = slideInVertically(tween(280)) { it / 2 } + fadeIn(tween(220)),
                    exit = slideOutVertically(tween(220)) { it / 2 } + fadeOut(tween(180))
                ) {
                    SettingsScreen(
                        settings = settings,
                        cloudStatus = ui.cloudStatus,
                        isSyncingCloud = ui.isSyncingCloud,
                        cachedCount = cachedEntries.size,
                        wordbookCount = wordbookItems.size,
                        onUpdate = vm::updateSettings,
                        onTestCloud = vm::testCloud,
                        onSyncCloud = vm::syncCloud,
                        onClose = { vm.openSettings(false) }
                    )
                }

                // Reader inline word lookup ModalBottomSheet
                ui.quickLookupWord?.let { quick ->
                    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
                    ModalBottomSheet(
                        onDismissRequest = vm::dismissQuickLookup,
                        sheetState = sheetState,
                        containerColor = palette.card
                    ) {
                        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 8.dp)) {
                            Text(quick.word, style = MaterialTheme.typography.headlineSmall, color = palette.ink)
                            if (quick.phonetic.isNotBlank()) {
                                Text(quick.phonetic, style = MaterialTheme.typography.labelMedium, color = palette.muted)
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(quick.translation.ifBlank { quick.short }, style = MaterialTheme.typography.bodyLarge, color = palette.inkSoft)
                            Spacer(Modifier.height(14.dp))
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(palette.ink)
                                    .springPressable(onClick = {
                                        vm.dismissQuickLookup()
                                        vm.lookup(quick.word)
                                    })
                                    .padding(horizontal = 16.dp, vertical = 9.dp)
                            ) {
                                Text("打开完整词卡", style = MaterialTheme.typography.labelMedium, color = palette.paper)
                            }
                            Spacer(Modifier.height(24.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BottomDock(activeTab: MainTab, onSelect: (MainTab) -> Unit) {
    val palette = LocalTalkPalette.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.paper)
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(999.dp))
                .background(palette.card)
                .border(1.dp, palette.line, RoundedCornerShape(999.dp))
                .padding(horizontal = 6.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            MainTab.entries.forEach { tab ->
                val active = tab == activeTab
                val icon = when (tab) {
                    MainTab.DICT -> Icons.Rounded.MenuBook
                    MainTab.TRANSLATE -> Icons.Rounded.Translate
                    MainTab.READER -> Icons.Rounded.AutoStories
                    MainTab.WORDBOOK -> Icons.Rounded.CollectionsBookmark
                }
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (active) palette.ink else palette.card)
                        .springPressable(onClick = { onSelect(tab) })
                        .padding(vertical = 9.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(icon, contentDescription = tab.label, tint = if (active) palette.paper else palette.muted, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.size(4.dp))
                    Text(
                        text = tab.label,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (active) palette.paper else palette.muted
                    )
                }
            }
        }
    }
}
