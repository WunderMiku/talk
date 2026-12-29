package app.wundermiku.talk.nativeapp.platform

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import app.wundermiku.talk.nativeapp.data.engine.DailyWordEngine
import java.time.LocalDate

class TalkDailyGlanceWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val daily = DailyWordEngine.pick(LocalDate.now())
        val deepLink = Intent(Intent.ACTION_VIEW, Uri.parse("talknative://open?kind=word&q=${Uri.encode(daily.word)}"))
            .setPackage(context.packageName)

        provideContent {
            Column(
                modifier = GlanceModifier
                    .fillMaxSize()
                    .background(Color(0xFF171813))
                    .cornerRadius(22.dp)
                    .padding(16.dp)
                    .clickable(actionStartActivity(deepLink)),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = daily.festivalBadge ?: "N° ${daily.dayOfYear} · 今日一词",
                    style = TextStyle(color = ColorProvider(Color(0xFFB5B8A8)), fontSize = 10.sp)
                )
                Spacer(GlanceModifier.height(6.dp))
                Text(
                    text = daily.word,
                    style = TextStyle(
                        color = ColorProvider(Color(0xFFD9FF6B)),
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(3.dp))
                Text(
                    text = daily.phonetic,
                    style = TextStyle(color = ColorProvider(Color(0xFFC2C5B7)), fontSize = 11.sp),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(6.dp))
                Text(
                    text = daily.translation,
                    style = TextStyle(color = ColorProvider(Color(0xFFFBF9F3)), fontSize = 12.sp),
                    maxLines = 2
                )
            }
        }
    }
}

class TalkDailyWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TalkDailyGlanceWidget()
}
