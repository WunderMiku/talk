package app.wundermiku.talk.nativeapp.ui.theme

import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.sign

/**
 * 120Hz GPU-only native motion specifications tuned to match talk.'s editorial tactility.
 */
object TalkMotion {
    val SnappySpring = spring<Float>(
        dampingRatio = 0.82f,
        stiffness = 520f
    )
    val CardSettleSpring = spring<Float>(
        dampingRatio = 0.78f,
        stiffness = 380f
    )
    val EdgeReboundSpring = spring<Float>(
        dampingRatio = 0.62f,
        stiffness = 460f
    )
}

/**
 * Pure Kotlin non-linear swipe physics for the Wordbook flashcard deck (directly unit-tested).
 */
object WordbookSwipePhysics {
    const val DEFAULT_THRESHOLD_PX = 160f
    const val FLICK_VELOCITY_PX_PER_SEC = 750f
    const val MAX_EDGE_RESIST_PX = 76f

    /**
     * Applies smooth non-linear resistance. At boundary edges (no neighbor card),
     * displacement compresses asymptotically toward MAX_EDGE_RESIST_PX.
     */
    fun dampedOffset(rawDx: Float, hasNeighbor: Boolean): Float {
        if (rawDx == 0f) return 0f
        if (!hasNeighbor) {
            val s = sign(rawDx)
            val norm = abs(rawDx) / 190f
            return s * MAX_EDGE_RESIST_PX * (norm / (1f + norm))
        }
        return sign(rawDx) * (abs(rawDx).toDouble().pow(0.92).toFloat() * 1.15f)
    }

    /**
     * Returns -1 (prev), +1 (next), or 0 (rebound).
     */
    fun resolveSwipe(
        rawDx: Float,
        velocityX: Float,
        hasPrev: Boolean,
        hasNext: Boolean,
        thresholdPx: Float = DEFAULT_THRESHOLD_PX
    ): Int {
        val wantNext = rawDx < -thresholdPx || (rawDx < -48f && velocityX < -FLICK_VELOCITY_PX_PER_SEC)
        val wantPrev = rawDx > thresholdPx || (rawDx > 48f && velocityX > FLICK_VELOCITY_PX_PER_SEC)
        return when {
            wantNext && hasNext -> 1
            wantPrev && hasPrev -> -1
            else -> 0
        }
    }
}

@Composable
fun isReducedMotionEnabled(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f
            ) == 0f
        }.getOrDefault(false)
    }
}

/**
 * Tactile 0.97x GPU-only press feedback with native Android haptics.
 */
fun Modifier.springPressable(
    enabled: Boolean = true,
    haptic: Boolean = true,
    pressedScale: Float = 0.97f,
    onClick: () -> Unit
): Modifier = composed {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale = remember { Animatable(1f) }
    val view = LocalView.current

    LaunchedEffect(pressed) {
        scale.animateTo(
            targetValue = if (pressed && enabled) pressedScale else 1f,
            animationSpec = TalkMotion.SnappySpring
        )
    }

    this
        .graphicsLayer {
            scaleX = scale.value
            scaleY = scale.value
        }
        .clickable(
            interactionSource = interactionSource,
            indication = null,
            enabled = enabled
        ) {
            if (haptic) view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            onClick()
        }
}

/**
 * Signature editorial per-letter letterpress entrance animation for BOTH single words
 * and multi-word chunks! Runs purely inside graphicsLayer on the GPU thread and keeps
 * every character 100% visible under reduced-motion system settings.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LetterpressHeadword(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
    animate: Boolean = true
) {
    val reduceMotion = isReducedMotionEnabled() || !animate
    val words = remember(text) { text.trim().split(Regex(" +")).filter { it.isNotEmpty() } }
    val totalLetters = remember(words) { words.sumOf { it.length }.coerceAtLeast(1) }
    // Keep long multi-word chunks brisk by compressing total stagger window to <= 560ms.
    val stepMs = remember(totalLetters) {
        if (totalLetters <= 16) 34L else (544L / totalLetters).coerceAtLeast(14L)
    }

    var cursor = 0
    FlowRow(
        modifier = modifier.semantics { contentDescription = text },
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        words.forEach { token ->
            val tokenStartIndex = cursor
            cursor += token.length
            Row {
                token.forEachIndexed { idx, ch ->
                    val globalIdx = tokenStartIndex + idx
                    val progress = remember(text, globalIdx, reduceMotion) {
                        Animatable(if (reduceMotion) 1f else 0f)
                    }
                    LaunchedEffect(text, globalIdx, reduceMotion) {
                        if (!reduceMotion) {
                            launch {
                                delay(globalIdx * stepMs)
                                progress.animateTo(
                                    targetValue = 1f,
                                    animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing)
                                )
                            }
                        } else {
                            progress.snapTo(1f)
                        }
                    }

                    Text(
                        text = ch.toString(),
                        style = style,
                        color = color,
                        modifier = Modifier.graphicsLayer {
                            val p = progress.value
                            alpha = p
                            translationY = (1f - p) * 26f
                            rotationZ = (1f - p) * 3f
                            transformOrigin = TransformOrigin(0.5f, 0.8f)
                        }
                    )
                }
            }
        }
    }
}
