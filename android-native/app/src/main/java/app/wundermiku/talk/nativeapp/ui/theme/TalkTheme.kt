package app.wundermiku.talk.nativeapp.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import app.wundermiku.talk.nativeapp.data.model.ColorSchemeMode
import app.wundermiku.talk.nativeapp.data.model.ThemeId

@Immutable
data class TalkPalette(
    val id: ThemeId,
    val isDark: Boolean,
    val paper: Color,
    val card: Color,
    val ink: Color,
    val inkSoft: Color,
    val muted: Color,
    val line: Color,
    val accent: Color,
    val accentFill: Color,
    val onAccent: Color,
    val dailyBg: Color,
    val dailyInk: Color,
    val dailyAccent: Color,
    val coral: Color,
    val displayFont: FontFamily
)

val PaperPalette = TalkPalette(
    id = ThemeId.PAPER,
    isDark = false,
    paper = Color(0xFFFBF9F3),
    card = Color(0xFFFFFFFF),
    ink = Color(0xFF171813),
    inkSoft = Color(0xFF3E4037),
    muted = Color(0xFF6B6E60),
    line = Color(0x1F171813),
    accent = Color(0xFF4F6200),
    accentFill = Color(0xFFD9FF6B),
    onAccent = Color(0xFF171813),
    dailyBg = Color(0xFF151612),
    dailyInk = Color(0xFFFBF9F3),
    dailyAccent = Color(0xFFD9FF6B),
    coral = Color(0xFFC85B40),
    displayFont = FontFamily.SansSerif
)

val FolioPressPalette = TalkPalette(
    id = ThemeId.FOLIO_PRESS,
    isDark = false,
    paper = Color(0xFFF6F1E6),
    card = Color(0xFFFFFCF6),
    ink = Color(0xFF1F1C18),
    inkSoft = Color(0xFF433D35),
    muted = Color(0xFF6F665B),
    line = Color(0x261F1C18),
    accent = Color(0xFF1C4A38),
    accentFill = Color(0xFF1C4A38),
    onAccent = Color(0xFFF6F1E6),
    dailyBg = Color(0xFF1A2B24),
    dailyInk = Color(0xFFF6F1E6),
    dailyAccent = Color(0xFFE7C785),
    coral = Color(0xFF8C2D38),
    displayFont = FontFamily.Serif
)

val StillPalette = TalkPalette(
    id = ThemeId.STILL,
    isDark = false,
    paper = Color(0xFFF6F6F4),
    card = Color(0xFFFFFFFF),
    ink = Color(0xFF111111),
    inkSoft = Color(0xFF383838),
    muted = Color(0xFF6E6E6E),
    line = Color(0x1E111111),
    accent = Color(0xFF111111),
    accentFill = Color(0xFF111111),
    onAccent = Color(0xFFFFFFFF),
    dailyBg = Color(0xFF141414),
    dailyInk = Color(0xFFF6F6F4),
    dailyAccent = Color(0xFFFFFFFF),
    coral = Color(0xFF3F3F3F),
    displayFont = FontFamily.SansSerif
)

val NocturnePalette = TalkPalette(
    id = ThemeId.NOCTURNE,
    isDark = true,
    paper = Color(0xFF121412),
    card = Color(0xFF1A1E1B),
    ink = Color(0xFFF1EEE6),
    inkSoft = Color(0xFFC8C5BB),
    muted = Color(0xFF969A90),
    line = Color(0x28F1EEE6),
    accent = Color(0xFF7ECBA5),
    accentFill = Color(0xFF4E9A76),
    onAccent = Color(0xFF0E1411),
    dailyBg = Color(0xFF0C0E0C),
    dailyInk = Color(0xFFF1EEE6),
    dailyAccent = Color(0xFF7ECBA5),
    coral = Color(0xFFD68D77),
    displayFont = FontFamily.Serif
)

fun paletteFor(themeId: ThemeId, colorScheme: ColorSchemeMode, systemDark: Boolean): TalkPalette {
    val wantDark = when (colorScheme) {
        ColorSchemeMode.DARK -> true
        ColorSchemeMode.LIGHT -> false
        ColorSchemeMode.SYSTEM -> systemDark
    }
    if (wantDark) return NocturnePalette
    return when (themeId) {
        ThemeId.FOLIO_PRESS -> FolioPressPalette
        ThemeId.STILL -> StillPalette
        ThemeId.NOCTURNE -> NocturnePalette
        ThemeId.PAPER -> PaperPalette
    }
}

val LocalTalkPalette = staticCompositionLocalOf { PaperPalette }

private fun buildTypography(display: FontFamily): Typography = Typography(
    displayLarge = TextStyle(
        fontFamily = display,
        fontWeight = FontWeight.Bold,
        fontSize = 42.sp,
        lineHeight = 50.sp, // >= 1.19x descender-safe clearance
        letterSpacing = (-1.6).sp
    ),
    displaySmall = TextStyle(
        fontFamily = display,
        fontWeight = FontWeight.Bold,
        fontSize = 32.sp,
        lineHeight = 40.sp, // >= 1.24x for wrapped multi-word chunks
        letterSpacing = (-0.8).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = display,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 29.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 24.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.5.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum"
    )
)

@Composable
fun TalkTheme(
    themeId: ThemeId,
    colorSchemeMode: ColorSchemeMode,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val palette = paletteFor(themeId, colorSchemeMode, systemDark)
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !palette.isDark
                isAppearanceLightNavigationBars = !palette.isDark
            }
        }
    }

    val m3Scheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.accent,
            onPrimary = palette.onAccent,
            background = palette.paper,
            surface = palette.card,
            onBackground = palette.ink,
            onSurface = palette.ink,
            outline = palette.line
        )
    } else {
        lightColorScheme(
            primary = palette.accentFill,
            onPrimary = palette.onAccent,
            background = palette.paper,
            surface = palette.card,
            onBackground = palette.ink,
            onSurface = palette.ink,
            outline = palette.line
        )
    }

    CompositionLocalProvider(LocalTalkPalette provides palette) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = buildTypography(palette.displayFont),
            content = content
        )
    }
}
