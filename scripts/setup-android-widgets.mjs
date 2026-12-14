/**
 * Android home screen widgets (editorial Daily Word/Quote + Stats card,
 * per-widget bindable Wordbook Flashcard with ‹ / › navigation & long-press
 * reconfiguration) and opt-in Morning Daily Word local notification generator.
 * Invoked by scripts/setup-android-native.mjs after `npx cap sync android`.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

async function writeTextFile(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}

export function patchWidgetManifest(manifest) {
  let out = String(manifest || "");
  const permissions = [
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.RECEIVE_BOOT_COMPLETED"
  ];
  for (const perm of permissions) {
    if (!out.includes(perm)) {
      out = out.replace(
        /<manifest[^>]*>/,
        (tag) => `${tag}\n    <uses-permission android:name="${perm}" />`
      );
    }
  }

  const declarations = [];
  if (!out.includes("TalkDailyWidgetProvider")) {
    declarations.push(`
        <receiver
            android:name=".TalkDailyWidgetProvider"
            android:label="@string/widget_daily_label"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/talk_daily_widget_info" />
        </receiver>`);
  }
  if (!out.includes("TalkWordbookWidgetProvider")) {
    declarations.push(`
        <receiver
            android:name=".TalkWordbookWidgetProvider"
            android:label="@string/widget_wordbook_label"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/talk_wordbook_widget_info" />
        </receiver>`);
  }
  if (!out.includes("TalkWordbookConfigActivity")) {
    declarations.push(`
        <activity
            android:name=".TalkWordbookConfigActivity"
            android:label="@string/widget_wordbook_config_title"
            android:exported="true"
            android:theme="@android:style/Theme.DeviceDefault.Dialog.NoActionBar">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" />
            </intent-filter>
        </activity>`);
  }
  if (!out.includes("TalkDailyNotifyReceiver")) {
    declarations.push(`
        <receiver
            android:name=".TalkDailyNotifyReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.DATE_CHANGED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>`);
  }

  if (declarations.length > 0) {
    out = out.replace(/<\/application>/, `${declarations.join("\n")}\n    </application>`);
  }
  return out;
}

async function writeWidgetResources(resDir) {
  await writeTextFile(
    path.join(resDir, "values/talk_widget_strings.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="widget_daily_label">talk. 每日词句</string>
    <string name="widget_daily_desc">每日一词 / 每日一句，克制现代排版，点开直达</string>
    <string name="widget_wordbook_label">talk. 词册卡片</string>
    <string name="widget_wordbook_desc">绑定一本词册，大字卡片搭配 ‹ / › 翻词，长按或点书名随时换册</string>
    <string name="widget_wordbook_config_title">选择绑定词册</string>
</resources>
`
  );

  const shapeXml = (radius) => `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#FFFFFFFF" />
    <corners android:radius="${radius}" />
</shape>
`;
  await writeTextFile(path.join(resDir, "drawable/bg_widget_card.xml"), shapeXml("24dp"));
  await writeTextFile(path.join(resDir, "drawable/bg_widget_pill.xml"), shapeXml("999dp"));

  await writeTextFile(
    path.join(resDir, "drawable/ic_stat_talk.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M9.5,4.5H12V8H15V10.4H12V15.4C12,16.5 12.6,17 13.7,17C14.3,17 14.7,16.9 15.1,16.7V19C14.5,19.3 13.7,19.5 12.8,19.5C10.5,19.5 9.5,18.2 9.5,15.7V10.4H7.5V8H9.5V4.5Z" />
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M18,16.5A1.5,1.5 0 1,1 15,16.5A1.5,1.5 0 1,1 18,16.5Z" />
</vector>
`
  );

  await writeTextFile(
    path.join(resDir, "xml/talk_daily_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_daily"
    android:description="@string/widget_daily_desc" />
`
  );

  await writeTextFile(
    path.join(resDir, "xml/talk_wordbook_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_wordbook"
    android:configure="app.wundermiku.talk.TalkWordbookConfigActivity"
    android:widgetFeatures="reconfigurable|configuration_optional"
    android:description="@string/widget_wordbook_desc" />
`
  );
}

async function writeWidgetLayouts(resDir) {
  await writeTextFile(
    path.join(resDir, "layout/widget_talk_daily.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:padding="4dp">

    <ImageView
        android:id="@+id/widget_bg_border"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <ImageView
        android:id="@+id/widget_bg"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:layout_margin="1dp"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingStart="18dp"
        android:paddingTop="13dp"
        android:paddingEnd="18dp"
        android:paddingBottom="12dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <LinearLayout
                android:id="@+id/widget_mode_btn"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:gravity="center_vertical"
                android:orientation="horizontal"
                android:paddingTop="2dp"
                android:paddingEnd="8dp"
                android:paddingBottom="2dp">

                <ImageView
                    android:id="@+id/widget_mode_dot"
                    android:layout_width="6dp"
                    android:layout_height="6dp"
                    android:scaleType="fitXY"
                    android:src="@drawable/bg_widget_pill" />

                <TextView
                    android:id="@+id/widget_mode_label"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="6dp"
                    android:text="每日一词"
                    android:textSize="11.5sp"
                    android:textStyle="bold" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_badge"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="今日词条"
                android:textSize="11sp" />

            <TextView
                android:id="@+id/widget_next_btn"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:paddingStart="10dp"
                android:paddingTop="2dp"
                android:paddingEnd="2dp"
                android:paddingBottom="2dp"
                android:text="↻"
                android:textSize="16sp"
                android:textStyle="bold" />
        </LinearLayout>

        <LinearLayout
            android:id="@+id/widget_body"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center_vertical"
            android:orientation="vertical"
            android:paddingTop="4dp"
            android:paddingBottom="4dp">

            <TextView
                android:id="@+id/widget_title"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:fontFamily="serif"
                android:includeFontPadding="false"
                android:lineSpacingMultiplier="1.12"
                android:maxLines="2"
                android:text="serendipity"
                android:textSize="30sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_sub"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="4dp"
                android:ellipsize="end"
                android:fontFamily="monospace"
                android:maxLines="1"
                android:text="/ˌser.ənˈdɪp.ə.ti/ · n."
                android:textSize="12.5sp" />

            <TextView
                android:id="@+id/widget_meaning"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="6dp"
                android:ellipsize="end"
                android:lineSpacingMultiplier="1.2"
                android:maxLines="2"
                android:text="意外发现美好事物的运气"
                android:textSize="15.5sp" />

            <TextView
                android:id="@+id/widget_example"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="5dp"
                android:ellipsize="end"
                android:fontFamily="serif"
                android:lineSpacingMultiplier="1.2"
                android:maxLines="2"
                android:textSize="12.5sp"
                android:visibility="gone" />
        </LinearLayout>

        <TextView
            android:id="@+id/widget_stats"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:fontFamily="monospace"
            android:maxLines="1"
            android:paddingTop="4dp"
            android:text="talk. · 离线就绪"
            android:textSize="11sp" />
    </LinearLayout>
</FrameLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:padding="4dp">

    <ImageView
        android:id="@+id/widget_wb_bg_border"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <ImageView
        android:id="@+id/widget_wb_bg"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:layout_margin="1dp"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingStart="18dp"
        android:paddingTop="13dp"
        android:paddingEnd="18dp"
        android:paddingBottom="12dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <LinearLayout
                android:id="@+id/widget_wb_book_btn"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:gravity="center_vertical"
                android:orientation="horizontal"
                android:paddingTop="2dp"
                android:paddingEnd="8dp"
                android:paddingBottom="2dp">

                <ImageView
                    android:id="@+id/widget_wb_dot"
                    android:layout_width="6dp"
                    android:layout_height="6dp"
                    android:scaleType="fitXY"
                    android:src="@drawable/bg_widget_pill" />

                <TextView
                    android:id="@+id/widget_wb_title"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="6dp"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:text="精选示例词册 ▾"
                    android:textSize="12sp"
                    android:textStyle="bold" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_wb_counter"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:fontFamily="monospace"
                android:maxLines="1"
                android:paddingStart="8dp"
                android:paddingTop="2dp"
                android:paddingBottom="2dp"
                android:text="1 / 12"
                android:textSize="11.5sp" />
        </LinearLayout>

        <LinearLayout
            android:id="@+id/widget_wb_body"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center_vertical"
            android:orientation="vertical"
            android:paddingTop="4dp"
            android:paddingBottom="4dp">

            <TextView
                android:id="@+id/widget_wb_word"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:fontFamily="serif"
                android:includeFontPadding="false"
                android:lineSpacingMultiplier="1.12"
                android:maxLines="2"
                android:text="serendipity"
                android:textSize="30sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_wb_phonetic"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="4dp"
                android:ellipsize="end"
                android:fontFamily="monospace"
                android:maxLines="1"
                android:text="/ˌser.ənˈdɪp.ə.ti/ · n."
                android:textSize="12.5sp" />

            <TextView
                android:id="@+id/widget_wb_meaning"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="6dp"
                android:ellipsize="end"
                android:lineSpacingMultiplier="1.2"
                android:maxLines="2"
                android:text="意外发现美好事物的运气"
                android:textSize="15.5sp" />

            <TextView
                android:id="@+id/widget_wb_example"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="5dp"
                android:ellipsize="end"
                android:fontFamily="serif"
                android:lineSpacingMultiplier="1.2"
                android:maxLines="2"
                android:textSize="12.5sp"
                android:visibility="gone" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <FrameLayout
                android:id="@+id/widget_wb_prev_btn"
                android:layout_width="52dp"
                android:layout_height="30dp">

                <ImageView
                    android:id="@+id/widget_wb_prev_bg"
                    android:layout_width="match_parent"
                    android:layout_height="match_parent"
                    android:scaleType="fitXY"
                    android:src="@drawable/bg_widget_pill" />

                <TextView
                    android:id="@+id/widget_wb_prev_label"
                    android:layout_width="match_parent"
                    android:layout_height="match_parent"
                    android:gravity="center"
                    android:includeFontPadding="false"
                    android:text="‹"
                    android:textSize="18sp"
                    android:textStyle="bold" />
            </FrameLayout>

            <TextView
                android:id="@+id/widget_wb_hint"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:gravity="center"
                android:maxLines="1"
                android:paddingStart="6dp"
                android:paddingEnd="6dp"
                android:text="点击看词 · 长按换册"
                android:textSize="11sp" />

            <FrameLayout
                android:id="@+id/widget_wb_next_btn"
                android:layout_width="52dp"
                android:layout_height="30dp">

                <ImageView
                    android:id="@+id/widget_wb_next_bg"
                    android:layout_width="match_parent"
                    android:layout_height="match_parent"
                    android:scaleType="fitXY"
                    android:src="@drawable/bg_widget_pill" />

                <TextView
                    android:id="@+id/widget_wb_next_label"
                    android:layout_width="match_parent"
                    android:layout_height="match_parent"
                    android:gravity="center"
                    android:includeFontPadding="false"
                    android:text="›"
                    android:textSize="18sp"
                    android:textStyle="bold" />
            </FrameLayout>
        </LinearLayout>
    </LinearLayout>
</FrameLayout>
`
  );
}

const TALK_WIDGET_STORE_JAVA = `package app.wundermiku.talk;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TalkWidgetStore {
    private static final String PREFS = "talk_widget_prefs";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_MODE = "daily_mode";
    private static final String KEY_WORD_OFFSET = "word_offset";
    private static final String KEY_WORD_OFFSET_DATE = "word_offset_date";
    private static final String KEY_QUOTE_INDEX = "quote_index";
    private static final String KEY_DEFAULT_BOOK = "default_bound_book_id";
    private static final String KEY_NOTIFY_ENABLED = "notify_enabled";
    private static final String KEY_NOTIFY_HOUR = "notify_hour";
    private static final String KEY_NOTIFY_MINUTE = "notify_minute";
    private static final String KEY_LAST_NOTIFIED = "last_notified_date";

    private TalkWidgetStore() { }

    public static final class ThemeColors {
        public final int bg;
        public final int card;
        public final int ink;
        public final int muted;
        public final int accent;
        public final int accentBg;
        public final int border;
        public final boolean isDark;

        ThemeColors(int bg, int card, int ink, int muted, int accent, int accentBg, int border, boolean isDark) {
            this.bg = bg;
            this.card = card;
            this.ink = ink;
            this.muted = muted;
            this.accent = accent;
            this.accentBg = accentBg;
            this.border = border;
            this.isDark = isDark;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static int parseColorSafe(String hex, String fallbackHex) {
        try {
            if (hex != null && !hex.trim().isEmpty()) return Color.parseColor(hex.trim());
        } catch (Exception ignored) { }
        return Color.parseColor(fallbackHex);
    }

    public static void saveSnapshot(Context ctx, String json) {
        if (json == null || json.trim().isEmpty()) return;
        prefs(ctx).edit().putString(KEY_SNAPSHOT, json).apply();
    }

    public static JSONObject getSnapshot(Context ctx) {
        String raw = prefs(ctx).getString(KEY_SNAPSHOT, "");
        if (raw == null || raw.isEmpty()) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    public static ThemeColors getThemeColors(Context ctx) {
        JSONObject snap = getSnapshot(ctx);
        JSONObject t = snap.optJSONObject("theme");
        if (t == null) t = new JSONObject();
        return new ThemeColors(
            parseColorSafe(t.optString("bg", "#f3f0e7"), "#f3f0e7"),
            parseColorSafe(t.optString("card", "#fbf9f3"), "#fbf9f3"),
            parseColorSafe(t.optString("ink", "#171813"), "#171813"),
            parseColorSafe(t.optString("muted", "#717269"), "#717269"),
            parseColorSafe(t.optString("accent", "#557000"), "#557000"),
            parseColorSafe(t.optString("accentBg", "#e8f3b5"), "#e8f3b5"),
            parseColorSafe(t.optString("border", "#ddd8cb"), "#ddd8cb"),
            t.optBoolean("isDark", false)
        );
    }

    public static String getTodayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static String getLang(Context ctx) {
        return getSnapshot(ctx).optString("lang", "zh");
    }

    public static String getDailyMode(Context ctx) {
        String mode = prefs(ctx).getString(KEY_MODE, "word");
        return "quote".equals(mode) ? "quote" : "word";
    }

    public static String toggleDailyMode(Context ctx) {
        String next = "quote".equals(getDailyMode(ctx)) ? "word" : "quote";
        prefs(ctx).edit().putString(KEY_MODE, next).apply();
        return next;
    }

    public static int getWordOffset(Context ctx) {
        SharedPreferences sp = prefs(ctx);
        String today = getTodayKey();
        if (!today.equals(sp.getString(KEY_WORD_OFFSET_DATE, ""))) return 0;
        return Math.max(0, sp.getInt(KEY_WORD_OFFSET, 0));
    }

    public static int bumpWordOffset(Context ctx) {
        String today = getTodayKey();
        int next = getWordOffset(ctx) + 1;
        prefs(ctx).edit()
            .putString(KEY_WORD_OFFSET_DATE, today)
            .putInt(KEY_WORD_OFFSET, next)
            .apply();
        return next;
    }

    public static int getQuoteIndex(Context ctx) {
        return Math.max(0, prefs(ctx).getInt(KEY_QUOTE_INDEX, 0));
    }

    public static int bumpQuoteIndex(Context ctx) {
        int next = getQuoteIndex(ctx) + 1;
        prefs(ctx).edit().putInt(KEY_QUOTE_INDEX, next).apply();
        return next;
    }

    private static JSONArray fallbackWords() {
        JSONArray arr = new JSONArray();
        try {
            arr.put(new JSONObject().put("word", "serendipity").put("phonetic", "/ˌser.ənˈdɪp.ə.ti/").put("pos", "n.")
                .put("meaning", "意外发现美好事物的运气").put("example", "Finding a quiet café on a rainy street was pure serendipity.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "ephemeral").put("phonetic", "/ɪˈfem.ər.əl/").put("pos", "adj.")
                .put("meaning", "转瞬即逝的；短暂的").put("example", "Twilight is an ephemeral truce between daylight and dark.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "resilient").put("phonetic", "/rɪˈzɪl.i.ənt/").put("pos", "adj.")
                .put("meaning", "有韧性的；能迅速恢复的").put("example", "Small habits make attention surprisingly resilient.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "luminous").put("phonetic", "/ˈluː.mɪ.nəs/").put("pos", "adj.")
                .put("meaning", "发光的；明晰动人的").put("example", "She kept a notebook of luminous lines from evening walks.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "solace").put("phonetic", "/ˈsɒl.ɪs/").put("pos", "n.")
                .put("meaning", "慰藉；宽慰").put("example", "A slow paragraph before sleep offers quiet solace.").put("badge", "今日词条"));
        } catch (Exception ignored) { }
        return arr;
    }

    private static JSONArray fallbackQuotes() {
        JSONArray arr = new JSONArray();
        try {
            arr.put(new JSONObject().put("id", "s-1").put("kind", "sentence")
                .put("en", "We are all ephemeral guests on a planet that will outlast us.")
                .put("query", "We are all ephemeral guests on a planet that will outlast us.")
                .put("zh", "我们都是这颗终将比我们长久的星球上的短暂过客。"));
            arr.put(new JSONObject().put("id", "s-2").put("kind", "sentence")
                .put("en", "Attention is the quiet craft of noticing what others hurry past.")
                .put("query", "Attention is the quiet craft of noticing what others hurry past.")
                .put("zh", "专注是一门安静的手艺：留意别人匆匆掠过的一切。"));
            arr.put(new JSONObject().put("id", "s-3").put("kind", "sentence")
                .put("en", "Read slowly enough to hear the weight of a single word.")
                .put("query", "Read slowly enough to hear the weight of a single word.")
                .put("zh", "慢下来读，直到听见一个词本身的重量。"));
        } catch (Exception ignored) { }
        return arr;
    }

    public static JSONObject getTodayWord(Context ctx, int offset) {
        JSONObject snap = getSnapshot(ctx);
        JSONArray sched = snap.optJSONArray("dailySchedule");
        JSONArray extra = snap.optJSONArray("extraWords");
        JSONArray pool = new JSONArray();
        String today = getTodayKey();
        int todayIdx = 0;
        if (sched != null && sched.length() > 0) {
            for (int i = 0; i < sched.length(); i++) {
                JSONObject item = sched.optJSONObject(i);
                if (item != null) {
                    if (today.equals(item.optString("dateKey", ""))) todayIdx = pool.length();
                    pool.put(item);
                }
            }
            if (todayIdx == 0 && sched.length() > 1) {
                todayIdx = Math.abs(Calendar.getInstance().get(Calendar.DAY_OF_YEAR)) % sched.length();
            }
        }
        if (extra != null) {
            for (int i = 0; i < extra.length(); i++) {
                JSONObject item = extra.optJSONObject(i);
                if (item != null) pool.put(item);
            }
        }
        if (pool.length() == 0) pool = fallbackWords();
        int idx = (todayIdx + Math.max(0, offset)) % pool.length();
        JSONObject res = pool.optJSONObject(idx);
        return res != null ? res : new JSONObject();
    }

    public static JSONObject getQuote(Context ctx, int index) {
        JSONArray quotes = getSnapshot(ctx).optJSONArray("quotes");
        if (quotes == null || quotes.length() == 0) quotes = fallbackQuotes();
        int idx = Math.abs(index) % quotes.length();
        JSONObject q = quotes.optJSONObject(idx);
        return q != null ? q : new JSONObject();
    }

    public static JSONArray getBooks(Context ctx) {
        JSONArray books = getSnapshot(ctx).optJSONArray("books");
        if (books != null && books.length() > 0) return books;
        JSONArray fallback = new JSONArray();
        try {
            JSONArray items = new JSONArray();
            JSONArray fw = fallbackWords();
            for (int i = 0; i < fw.length(); i++) {
                JSONObject w = fw.getJSONObject(i);
                items.put(new JSONObject()
                    .put("term", w.optString("word", "serendipity"))
                    .put("kind", "word")
                    .put("phonetic", w.optString("phonetic", ""))
                    .put("pos", w.optString("pos", ""))
                    .put("meaning", w.optString("meaning", ""))
                    .put("example", w.optString("example", "")));
            }
            fallback.put(new JSONObject().put("id", "builtin-featured").put("name", "精选示例词册").put("count", items.length()).put("items", items));
        } catch (Exception ignored) { }
        return fallback;
    }

    public static String getDefaultBoundBookId(Context ctx) {
        String pref = prefs(ctx).getString(KEY_DEFAULT_BOOK, "");
        if (pref != null && !pref.isEmpty()) return pref;
        return getSnapshot(ctx).optString("boundBookId", "");
    }

    public static void setDefaultBoundBook(Context ctx, String bookId) {
        String clean = bookId != null ? bookId.trim() : "";
        SharedPreferences.Editor ed = prefs(ctx).edit().putString(KEY_DEFAULT_BOOK, clean);
        if (!clean.isEmpty()) {
            try {
                AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
                int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, TalkWordbookWidgetProvider.class));
                for (int id : ids) {
                    ed.putString("wb_book_" + id, clean);
                    ed.putInt("wb_idx_" + id, 0);
                }
            } catch (Exception ignored) { }
        }
        ed.apply();
        refreshAllWidgets(ctx);
    }

    public static String getWidgetBookId(Context ctx, int widgetId) {
        String own = prefs(ctx).getString("wb_book_" + widgetId, "");
        if (own != null && !own.isEmpty()) return own;
        return getDefaultBoundBookId(ctx);
    }

    public static void setWidgetBookId(Context ctx, int widgetId, String bookId) {
        String clean = bookId != null ? bookId.trim() : "";
        prefs(ctx).edit()
            .putString("wb_book_" + widgetId, clean)
            .putInt("wb_idx_" + widgetId, 0)
            .apply();
    }

    public static void clearWidgetState(Context ctx, int widgetId) {
        prefs(ctx).edit()
            .remove("wb_book_" + widgetId)
            .remove("wb_idx_" + widgetId)
            .apply();
    }

    public static JSONObject getBookForWidget(Context ctx, int widgetId) {
        JSONArray books = getBooks(ctx);
        String target = getWidgetBookId(ctx, widgetId);
        if (target != null && !target.isEmpty()) {
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.optJSONObject(i);
                if (b != null && target.equals(b.optString("id", ""))) return b;
            }
        }
        JSONObject first = books.optJSONObject(0);
        return first != null ? first : new JSONObject();
    }

    public static int getWidgetWordIndex(Context ctx, int widgetId) {
        return Math.max(0, prefs(ctx).getInt("wb_idx_" + widgetId, 0));
    }

    public static int stepWidgetWordIndex(Context ctx, int widgetId, int delta, int size) {
        if (size <= 0) return 0;
        int cur = getWidgetWordIndex(ctx, widgetId);
        int next = ((cur + delta) % size + size) % size;
        prefs(ctx).edit().putInt("wb_idx_" + widgetId, next).apply();
        return next;
    }

    public static String getStatsLine(Context ctx) {
        JSONObject st = getSnapshot(ctx).optJSONObject("stats");
        if (st == null) return "talk. · 离线词句库";
        int saved = st.optInt("savedWords", 0);
        int cached = st.optInt("cachedWords", 0);
        int sent = st.optInt("savedSentences", 0);
        int docs = st.optInt("readerDocs", 0);
        String lang = getLang(ctx);
        if ("en".equals(lang) || "pure-en".equals(lang)) {
            return saved + " saved · " + cached + " cached · " + sent + " sent · " + docs + " docs";
        }
        return "词册 " + saved + " · 缓存 " + cached + " · 句本 " + sent + " · 精读 " + docs;
    }

    public static String getDeepLinkScheme(Context ctx) {
        try {
            int id = ctx.getResources().getIdentifier("custom_url_scheme", "string", ctx.getPackageName());
            if (id != 0) {
                String val = ctx.getString(id);
                if (val != null && !val.trim().isEmpty()) return val.trim();
            }
        } catch (Exception ignored) { }
        return ctx.getPackageName();
    }

    public static String buildOpenUrl(Context ctx, String kind, String q, String id, String bookId) {
        Uri.Builder b = new Uri.Builder()
            .scheme(getDeepLinkScheme(ctx))
            .authority("open")
            .appendQueryParameter("kind", kind != null ? kind : "home");
        if (q != null && !q.isEmpty()) b.appendQueryParameter("q", q);
        if (id != null && !id.isEmpty()) b.appendQueryParameter("id", id);
        if (bookId != null && !bookId.isEmpty()) b.appendQueryParameter("bookId", bookId);
        return b.build().toString();
    }

    public static Intent buildDeepLinkIntent(Context ctx, String url) {
        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        if (url != null && !url.isEmpty()) {
            intent.setData(Uri.parse(url));
            intent.putExtra("talk_deeplink_url", url);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return intent;
    }

    public static PendingIntent buildActivityPendingIntent(Context ctx, int reqCode, String url) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(ctx, reqCode, buildDeepLinkIntent(ctx, url), flags);
    }

    public static void saveNotificationConfig(Context ctx, boolean enabled, int hour, int minute) {
        int h = Math.max(0, Math.min(23, hour));
        int m = Math.max(0, Math.min(59, minute));
        prefs(ctx).edit()
            .putBoolean(KEY_NOTIFY_ENABLED, enabled)
            .putInt(KEY_NOTIFY_HOUR, h)
            .putInt(KEY_NOTIFY_MINUTE, m)
            .apply();
    }

    public static boolean isNotifyEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_NOTIFY_ENABLED, false);
    }

    public static int getNotifyHour(Context ctx) {
        return prefs(ctx).getInt(KEY_NOTIFY_HOUR, 8);
    }

    public static int getNotifyMinute(Context ctx) {
        return prefs(ctx).getInt(KEY_NOTIFY_MINUTE, 0);
    }

    public static String getLastNotifiedDate(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_NOTIFIED, "");
    }

    public static void setLastNotifiedDate(Context ctx, String dateKey) {
        prefs(ctx).edit().putString(KEY_LAST_NOTIFIED, dateKey != null ? dateKey : "").apply();
    }

    public static void refreshAllWidgets(Context ctx) {
        TalkDailyWidgetProvider.updateAll(ctx);
        TalkWordbookWidgetProvider.updateAll(ctx);
    }
}
`;

const TALK_DAILY_WIDGET_PROVIDER_JAVA = `package app.wundermiku.talk;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TalkDailyWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_MODE = "app.wundermiku.talk.WIDGET_TOGGLE_DAILY_MODE";
    public static final String ACTION_NEXT_ITEM = "app.wundermiku.talk.WIDGET_NEXT_DAILY_ITEM";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String act = intent != null ? intent.getAction() : "";
        if (ACTION_TOGGLE_MODE.equals(act)) {
            TalkWidgetStore.toggleDailyMode(context);
            updateAll(context);
        } else if (ACTION_NEXT_ITEM.equals(act)) {
            if ("quote".equals(TalkWidgetStore.getDailyMode(context))) {
                TalkWidgetStore.bumpQuoteIndex(context);
            } else {
                TalkWidgetStore.bumpWordOffset(context);
            }
            updateAll(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context, appWidgetManager, id));
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, appWidgetManager, appWidgetId));
    }

    public static void updateAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkDailyWidgetProvider.class));
        for (int id : ids) {
            mgr.updateAppWidget(id, buildRemoteViews(context, mgr, id));
        }
    }

    private static PendingIntent broadcastIntent(Context context, String action, int reqCode) {
        Intent i = new Intent(context, TalkDailyWidgetProvider.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, reqCode, i, flags);
    }

    public static RemoteViews buildRemoteViews(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_talk_daily);
        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(context);
        String mode = TalkWidgetStore.getDailyMode(context);
        String lang = TalkWidgetStore.getLang(context);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        int minHeightDp = 120;
        try {
            Bundle opts = mgr.getAppWidgetOptions(widgetId);
            if (opts != null && opts.containsKey(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)) {
                minHeightDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120);
            }
        } catch (Exception ignored) { }
        boolean isTall = minHeightDp >= 175;
        boolean isCompact = minHeightDp > 0 && minHeightDp < 105;

        views.setInt(R.id.widget_bg_border, "setColorFilter", c.border);
        views.setInt(R.id.widget_bg, "setColorFilter", c.bg);
        views.setInt(R.id.widget_mode_dot, "setColorFilter", c.accent);
        views.setTextColor(R.id.widget_mode_label, c.accent);
        views.setTextColor(R.id.widget_badge, c.muted);
        views.setTextColor(R.id.widget_next_btn, c.muted);
        views.setTextColor(R.id.widget_title, c.ink);
        views.setTextColor(R.id.widget_sub, c.muted);
        views.setTextColor(R.id.widget_meaning, c.ink);
        views.setTextColor(R.id.widget_example, c.muted);
        views.setTextColor(R.id.widget_stats, c.muted);

        String openUrl;
        if ("quote".equals(mode)) {
            JSONObject q = TalkWidgetStore.getQuote(context, TalkWidgetStore.getQuoteIndex(context));
            String en = q.optString("en", "Attention is the quiet craft of noticing what others hurry past.");
            String query = q.optString("query", en);
            String zh = q.optString("zh", "");
            String qId = q.optString("id", "");
            String qKind = "word".equals(q.optString("kind", "")) && !qId.isEmpty() ? "word" : "sentence";

            views.setTextViewText(R.id.widget_mode_label, isEn ? "Daily Quote" : "每日一句");
            views.setTextViewText(R.id.widget_badge, "vault".equals(q.optString("source", "")) ? (isEn ? "Sentence Vault" : "句本") : "");
            views.setTextViewText(R.id.widget_title, en);
            views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, en.length() <= 70 ? 18.5f : 16.5f);
            views.setViewVisibility(R.id.widget_sub, View.GONE);
            views.setViewVisibility(R.id.widget_example, View.GONE);
            if (!zh.isEmpty() && !"pure-en".equals(lang)) {
                views.setTextViewText(R.id.widget_meaning, zh);
                views.setViewVisibility(R.id.widget_meaning, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_meaning, View.GONE);
            }
            openUrl = "word".equals(qKind)
                ? TalkWidgetStore.buildOpenUrl(context, "word", qId, "", "")
                : TalkWidgetStore.buildOpenUrl(context, "sentence", query, qId, "");
        } else {
            JSONObject w = TalkWidgetStore.getTodayWord(context, TalkWidgetStore.getWordOffset(context));
            String word = w.optString("word", "serendipity");
            String phonetic = w.optString("phonetic", "");
            String pos = w.optString("pos", "");
            String meaning = w.optString("meaning", "");
            String example = w.optString("example", "");
            String badge = w.optString("badge", isEn ? "Word of the day" : "今日词条");

            views.setTextViewText(R.id.widget_mode_label, isEn ? "Daily Word" : "每日一词");
            views.setTextViewText(R.id.widget_badge, badge);
            views.setTextViewText(R.id.widget_title, word);
            float titleSp = word.length() <= 13 ? 30f : (word.length() <= 20 ? 25f : 21f);
            views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, titleSp);

            String sub = !phonetic.isEmpty() && !pos.isEmpty() ? (phonetic + " · " + pos) : (!phonetic.isEmpty() ? phonetic : pos);
            if (!sub.isEmpty()) {
                views.setTextViewText(R.id.widget_sub, sub);
                views.setViewVisibility(R.id.widget_sub, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_sub, View.GONE);
            }

            if (!meaning.isEmpty()) {
                views.setTextViewText(R.id.widget_meaning, meaning);
                views.setViewVisibility(R.id.widget_meaning, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_meaning, View.GONE);
            }

            if (isTall && !example.isEmpty()) {
                views.setTextViewText(R.id.widget_example, example);
                views.setViewVisibility(R.id.widget_example, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_example, View.GONE);
            }
            openUrl = TalkWidgetStore.buildOpenUrl(context, "word", word, "", "");
        }

        views.setTextViewText(R.id.widget_stats, TalkWidgetStore.getStatsLine(context));
        views.setViewVisibility(R.id.widget_stats, isCompact ? View.GONE : View.VISIBLE);

        views.setOnClickPendingIntent(R.id.widget_mode_btn, broadcastIntent(context, ACTION_TOGGLE_MODE, 101));
        views.setOnClickPendingIntent(R.id.widget_next_btn, broadcastIntent(context, ACTION_NEXT_ITEM, 102));
        views.setOnClickPendingIntent(R.id.widget_body, TalkWidgetStore.buildActivityPendingIntent(context, 103, openUrl));
        views.setOnClickPendingIntent(
            R.id.widget_stats,
            TalkWidgetStore.buildActivityPendingIntent(context, 104, TalkWidgetStore.buildOpenUrl(context, "home", "", "", ""))
        );
        return views;
    }
}
`;

const TALK_WORDBOOK_WIDGET_PROVIDER_JAVA = `package app.wundermiku.talk;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class TalkWordbookWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_PREV_WORD = "app.wundermiku.talk.WIDGET_WORDBOOK_PREV";
    public static final String ACTION_NEXT_WORD = "app.wundermiku.talk.WIDGET_WORDBOOK_NEXT";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String act = intent != null ? intent.getAction() : "";
        if (!ACTION_PREV_WORD.equals(act) && !ACTION_NEXT_WORD.equals(act)) return;

        int delta = ACTION_PREV_WORD.equals(act) ? -1 : 1;
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            JSONObject book = TalkWidgetStore.getBookForWidget(context, widgetId);
            JSONArray items = book.optJSONArray("items");
            int len = items != null ? items.length() : 0;
            TalkWidgetStore.stepWidgetWordIndex(context, widgetId, delta, len);
            mgr.updateAppWidget(widgetId, buildRemoteViews(context, mgr, widgetId));
        } else {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkWordbookWidgetProvider.class));
            for (int id : ids) {
                JSONObject book = TalkWidgetStore.getBookForWidget(context, id);
                JSONArray items = book.optJSONArray("items");
                int len = items != null ? items.length() : 0;
                TalkWidgetStore.stepWidgetWordIndex(context, id, delta, len);
                mgr.updateAppWidget(id, buildRemoteViews(context, mgr, id));
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context, appWidgetManager, id));
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, appWidgetManager, appWidgetId));
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            TalkWidgetStore.clearWidgetState(context, id);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkWordbookWidgetProvider.class));
        for (int id : ids) {
            mgr.updateAppWidget(id, buildRemoteViews(context, mgr, id));
        }
    }

    private static PendingIntent navBroadcast(Context context, String action, int widgetId, int reqCode) {
        Intent i = new Intent(context, TalkWordbookWidgetProvider.class);
        i.setAction(action);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, reqCode, i, flags);
    }

    private static PendingIntent configActivityIntent(Context context, int widgetId, int reqCode) {
        Intent i = new Intent(context, TalkWordbookConfigActivity.class);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(context, reqCode, i, flags);
    }

    public static RemoteViews buildRemoteViews(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_talk_wordbook);
        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(context);
        String lang = TalkWidgetStore.getLang(context);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        int minHeightDp = 120;
        try {
            Bundle opts = mgr.getAppWidgetOptions(widgetId);
            if (opts != null && opts.containsKey(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)) {
                minHeightDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120);
            }
        } catch (Exception ignored) { }
        boolean isTall = minHeightDp >= 180;
        boolean isCompact = minHeightDp > 0 && minHeightDp < 105;

        JSONObject book = TalkWidgetStore.getBookForWidget(context, widgetId);
        String bookId = book.optString("id", "builtin-featured");
        String bookName = book.optString("name", isEn ? "Featured Deck" : "精选示例词册");
        JSONArray items = book.optJSONArray("items");
        int total = items != null ? items.length() : 0;

        views.setInt(R.id.widget_wb_bg_border, "setColorFilter", c.border);
        views.setInt(R.id.widget_wb_bg, "setColorFilter", c.bg);
        views.setInt(R.id.widget_wb_dot, "setColorFilter", c.accent);
        views.setTextColor(R.id.widget_wb_title, c.ink);
        views.setTextColor(R.id.widget_wb_counter, c.muted);
        views.setTextColor(R.id.widget_wb_word, c.ink);
        views.setTextColor(R.id.widget_wb_phonetic, c.muted);
        views.setTextColor(R.id.widget_wb_meaning, c.ink);
        views.setTextColor(R.id.widget_wb_example, c.muted);
        views.setInt(R.id.widget_wb_prev_bg, "setColorFilter", c.card);
        views.setInt(R.id.widget_wb_next_bg, "setColorFilter", c.card);
        views.setTextColor(R.id.widget_wb_prev_label, c.ink);
        views.setTextColor(R.id.widget_wb_next_label, c.ink);
        views.setTextColor(R.id.widget_wb_hint, c.muted);

        views.setTextViewText(R.id.widget_wb_title, bookName + " ▾");
        views.setTextViewText(R.id.widget_wb_hint, isCompact ? "" : (isEn ? "Tap word · Hold to switch" : "点击看词 · 长按换册"));
        views.setViewVisibility(R.id.widget_wb_hint, isCompact ? View.INVISIBLE : View.VISIBLE);

        String itemTerm = "serendipity";
        String itemKind = "word";
        if (total > 0) {
            int idx = TalkWidgetStore.getWidgetWordIndex(context, widgetId) % total;
            JSONObject item = items.optJSONObject(idx);
            if (item == null) item = new JSONObject();
            itemTerm = item.optString("term", "serendipity");
            itemKind = "chunk".equals(item.optString("kind", "")) ? "chunk" : "word";
            String phonetic = item.optString("phonetic", "");
            String pos = item.optString("pos", "");
            String meaning = item.optString("meaning", "");
            String example = item.optString("example", "");

            views.setTextViewText(R.id.widget_wb_counter, (idx + 1) + " / " + total);
            views.setTextViewText(R.id.widget_wb_word, itemTerm);
            float wordSp = itemTerm.length() <= 12 ? 30f : (itemTerm.length() <= 19 ? 25f : 21f);
            views.setTextViewTextSize(R.id.widget_wb_word, TypedValue.COMPLEX_UNIT_SP, wordSp);

            String sub = !phonetic.isEmpty() && !pos.isEmpty() ? (phonetic + " · " + pos) : (!phonetic.isEmpty() ? phonetic : pos);
            if (!sub.isEmpty()) {
                views.setTextViewText(R.id.widget_wb_phonetic, sub);
                views.setViewVisibility(R.id.widget_wb_phonetic, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_wb_phonetic, View.GONE);
            }

            if (!meaning.isEmpty()) {
                views.setTextViewText(R.id.widget_wb_meaning, meaning);
                views.setViewVisibility(R.id.widget_wb_meaning, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_wb_meaning, View.GONE);
            }

            if (isTall && !example.isEmpty()) {
                views.setTextViewText(R.id.widget_wb_example, example);
                views.setViewVisibility(R.id.widget_wb_example, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_wb_example, View.GONE);
            }
        } else {
            views.setTextViewText(R.id.widget_wb_counter, "0 / 0");
            views.setTextViewText(R.id.widget_wb_word, isEn ? "Empty deck" : "词册暂无词条");
            views.setTextViewTextSize(R.id.widget_wb_word, TypedValue.COMPLEX_UNIT_SP, 21f);
            views.setViewVisibility(R.id.widget_wb_phonetic, View.GONE);
            views.setTextViewText(R.id.widget_wb_meaning, isEn ? "Save words in talk. to review here" : "在 talk. 中收藏词条即可在此卡片翻看");
            views.setViewVisibility(R.id.widget_wb_meaning, View.VISIBLE);
            views.setViewVisibility(R.id.widget_wb_example, View.GONE);
        }

        int baseReq = Math.max(1, widgetId) * 10;
        views.setOnClickPendingIntent(R.id.widget_wb_book_btn, configActivityIntent(context, widgetId, baseReq + 1));
        views.setOnClickPendingIntent(
            R.id.widget_wb_counter,
            TalkWidgetStore.buildActivityPendingIntent(context, baseReq + 2, TalkWidgetStore.buildOpenUrl(context, "wordbook", "", "", bookId))
        );
        views.setOnClickPendingIntent(
            R.id.widget_wb_body,
            TalkWidgetStore.buildActivityPendingIntent(
                context,
                baseReq + 3,
                total > 0
                    ? TalkWidgetStore.buildOpenUrl(context, itemKind, itemTerm, "", "")
                    : TalkWidgetStore.buildOpenUrl(context, "wordbook", "", "", bookId)
            )
        );
        views.setOnClickPendingIntent(R.id.widget_wb_prev_btn, navBroadcast(context, ACTION_PREV_WORD, widgetId, baseReq + 4));
        views.setOnClickPendingIntent(R.id.widget_wb_next_btn, navBroadcast(context, ACTION_NEXT_WORD, widgetId, baseReq + 5));
        return views;
    }
}
`;

const TALK_WORDBOOK_CONFIG_ACTIVITY_JAVA = `package app.wundermiku.talk;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.Window;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

public class TalkWordbookConfigActivity extends Activity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    private int dp(int val) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, val, getResources().getDisplayMetrics()));
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        setResult(RESULT_CANCELED);

        Intent launch = getIntent();
        if (launch != null) {
            appWidgetId = launch.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        if (getWindow() != null) {
            getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }

        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(this);
        String lang = TalkWidgetStore.getLang(this);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);
        String currentBookId = TalkWidgetStore.getWidgetBookId(this, appWidgetId);

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(c.bg);
        cardBg.setCornerRadius(dp(22));
        cardBg.setStroke(dp(1), c.border);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(cardBg);
        root.setPadding(dp(20), dp(18), dp(20), dp(16));

        TextView kicker = new TextView(this);
        kicker.setText(isEn ? "WORDBOOK WIDGET" : "词册小组件");
        kicker.setTextColor(c.accent);
        kicker.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        kicker.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        root.addView(kicker);

        TextView title = new TextView(this);
        title.setText(isEn ? "Choose a deck to bind" : "选择要绑定的词册");
        title.setTextColor(c.ink);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f);
        title.setTypeface(Typeface.SERIF, Typeface.BOLD);
        title.setPadding(0, dp(4), 0, dp(12));
        root.addView(title);

        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        scrollLp.weight = 1f;
        scroll.setLayoutParams(scrollLp);

        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);

        JSONArray books = TalkWidgetStore.getBooks(this);
        for (int i = 0; i < books.length(); i++) {
            final JSONObject book = books.optJSONObject(i);
            if (book == null) continue;
            final String bid = book.optString("id", "");
            final String bname = book.optString("name", bid);
            int count = book.optInt("count", 0);
            boolean active = bid.equals(currentBookId) || (currentBookId.isEmpty() && i == 0);

            GradientDrawable rowBg = new GradientDrawable();
            rowBg.setColor(active ? c.accentBg : c.card);
            rowBg.setCornerRadius(dp(14));
            rowBg.setStroke(dp(1), active ? c.accent : c.border);

            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setBackground(rowBg);
            row.setPadding(dp(14), dp(12), dp(14), dp(12));
            LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            rowLp.bottomMargin = dp(8);
            row.setLayoutParams(rowLp);

            TextView nameTv = new TextView(this);
            nameTv.setText(bname);
            nameTv.setTextColor(c.ink);
            nameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
            nameTv.setTypeface(Typeface.DEFAULT_BOLD);
            LinearLayout.LayoutParams nameLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            nameTv.setLayoutParams(nameLp);
            row.addView(nameTv);

            TextView metaTv = new TextView(this);
            metaTv.setText((active ? "✓  " : "") + count + (isEn ? " words" : " 词"));
            metaTv.setTextColor(active ? c.accent : c.muted);
            metaTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
            metaTv.setTypeface(Typeface.MONOSPACE);
            row.addView(metaTv);

            row.setOnClickListener(v -> {
                TalkWidgetStore.setWidgetBookId(this, appWidgetId, bid);
                AppWidgetManager mgr = AppWidgetManager.getInstance(this);
                mgr.updateAppWidget(appWidgetId, TalkWordbookWidgetProvider.buildRemoteViews(this, mgr, appWidgetId));
                Intent result = new Intent();
                result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                setResult(RESULT_OK, result);
                finish();
            });
            list.addView(row);
        }
        scroll.addView(list);
        root.addView(scroll);

        LinearLayout footer = new LinearLayout(this);
        footer.setOrientation(LinearLayout.HORIZONTAL);
        footer.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        footer.setPadding(0, dp(8), 0, 0);

        TextView openAppBtn = new TextView(this);
        openAppBtn.setText(isEn ? "Manage in talk." : "在 talk. 中管理");
        openAppBtn.setTextColor(c.accent);
        openAppBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        openAppBtn.setPadding(dp(8), dp(8), dp(14), dp(8));
        openAppBtn.setOnClickListener(v -> {
            startActivity(TalkWidgetStore.buildDeepLinkIntent(this, TalkWidgetStore.buildOpenUrl(this, "wordbook", "", "", currentBookId)));
            finish();
        });
        footer.addView(openAppBtn);

        TextView cancelBtn = new TextView(this);
        cancelBtn.setText(isEn ? "Cancel" : "取消");
        cancelBtn.setTextColor(c.muted);
        cancelBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        cancelBtn.setPadding(dp(12), dp(8), dp(6), dp(8));
        cancelBtn.setOnClickListener(v -> finish());
        footer.addView(cancelBtn);

        root.addView(footer);
        setContentView(root);
        if (getWindow() != null) {
            int maxW = Math.min(dp(360), Math.round(getResources().getDisplayMetrics().widthPixels * 0.9f));
            getWindow().setLayout(maxW, LinearLayout.LayoutParams.WRAP_CONTENT);
        }
    }
}
`;

const TALK_DAILY_NOTIFY_SCHEDULER_JAVA = `package app.wundermiku.talk;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.Calendar;
import org.json.JSONObject;

public final class TalkDailyNotifyScheduler {
    public static final String CHANNEL_ID = "talk_daily_word";
    public static final String ACTION_FIRE = "app.wundermiku.talk.ACTION_FIRE_DAILY_NOTIFY";
    private static final int ALARM_REQ = 701;
    private static final int NOTIFY_ID = 702;

    private TalkDailyNotifyScheduler() { }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "每日一词早安推送", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("每天按设定时间发送当日推荐词条，点击直达词条详情");
        nm.createNotificationChannel(ch);
    }

    public static boolean hasNotificationPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static PendingIntent alarmPendingIntent(Context ctx) {
        Intent i = new Intent(ctx, TalkDailyNotifyReceiver.class);
        i.setAction(ACTION_FIRE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, ALARM_REQ, i, flags);
    }

    public static void scheduleNext(Context ctx) {
        ensureChannel(ctx);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmPendingIntent(ctx);
        am.cancel(pi);
        if (!TalkWidgetStore.isNotifyEnabled(ctx)) return;

        int hour = TalkWidgetStore.getNotifyHour(ctx);
        int minute = TalkWidgetStore.getNotifyMinute(ctx);
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 5000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        long triggerAt = cal.getTimeInMillis();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        } else {
            am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        }
    }

    public static void postDailyNotification(Context ctx, boolean isTest) {
        ensureChannel(ctx);
        if (!hasNotificationPermission(ctx)) return;
        String today = TalkWidgetStore.getTodayKey();
        if (!isTest && today.equals(TalkWidgetStore.getLastNotifiedDate(ctx))) return;

        JSONObject w = TalkWidgetStore.getTodayWord(ctx, 0);
        String word = w.optString("word", "serendipity");
        String phonetic = w.optString("phonetic", "");
        String pos = w.optString("pos", "");
        String meaning = w.optString("meaning", "点击在 talk. 中看透今日词条");
        String example = w.optString("example", "");
        String lang = TalkWidgetStore.getLang(ctx);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        String title = (isEn ? "Word of the day · " : "今日一词 · ") + word;
        StringBuilder body = new StringBuilder();
        if (!phonetic.isEmpty()) body.append(phonetic).append(" ");
        if (!pos.isEmpty()) body.append(pos).append(" · ");
        body.append(meaning);
        if (!example.isEmpty()) body.append("\\n").append(example);

        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(ctx);
        String url = TalkWidgetStore.buildOpenUrl(ctx, "word", word, "", "");
        PendingIntent tapIntent = TalkWidgetStore.buildActivityPendingIntent(ctx, NOTIFY_ID, url);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_talk)
            .setColor(c.accent)
            .setContentTitle(title)
            .setContentText(meaning)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body.toString()))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(tapIntent);

        try {
            NotificationManagerCompat.from(ctx).notify(NOTIFY_ID, builder.build());
            if (!isTest) TalkWidgetStore.setLastNotifiedDate(ctx, today);
        } catch (SecurityException ignored) { }
    }
}
`;

const TALK_DAILY_NOTIFY_RECEIVER_JAVA = `package app.wundermiku.talk;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TalkDailyNotifyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : "";
        if (TalkDailyNotifyScheduler.ACTION_FIRE.equals(action)) {
            TalkDailyNotifyScheduler.postDailyNotification(context, false);
            TalkWidgetStore.refreshAllWidgets(context);
            TalkDailyNotifyScheduler.scheduleNext(context);
        } else if (Intent.ACTION_DATE_CHANGED.equals(action)) {
            TalkWidgetStore.refreshAllWidgets(context);
        } else if (
            Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
        ) {
            TalkWidgetStore.refreshAllWidgets(context);
            TalkDailyNotifyScheduler.scheduleNext(context);
        }
    }
}
`;

async function writeWidgetJavaSources(javaPkgDir) {
  await writeTextFile(path.join(javaPkgDir, "TalkWidgetStore.java"), TALK_WIDGET_STORE_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkDailyWidgetProvider.java"), TALK_DAILY_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookWidgetProvider.java"), TALK_WORDBOOK_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookConfigActivity.java"), TALK_WORDBOOK_CONFIG_ACTIVITY_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkDailyNotifyScheduler.java"), TALK_DAILY_NOTIFY_SCHEDULER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkDailyNotifyReceiver.java"), TALK_DAILY_NOTIFY_RECEIVER_JAVA);
}

export async function setupAndroidWidgets({ androidDir }) {
  const manifestPath = path.join(androidDir, "app/src/main/AndroidManifest.xml");
  const manifest = await readFile(manifestPath, "utf8");
  const nextManifest = patchWidgetManifest(manifest);
  if (nextManifest !== manifest) {
    await writeFile(manifestPath, nextManifest, "utf8");
  }
  const resDir = path.join(androidDir, "app/src/main/res");
  await writeWidgetResources(resDir);
  await writeWidgetLayouts(resDir);
  const javaPkgDir = path.join(androidDir, "app/src/main/java/app/wundermiku/talk");
  await writeWidgetJavaSources(javaPkgDir);
}
