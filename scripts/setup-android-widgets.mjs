/**
 * Android home screen widgets (2x2 & 4x2 editorial Daily Word/Quote cards,
 * 2x2 & 4x2 direct-swipe bindable Wordbook flashcards with preview thumbnails)
 * and opt-in Morning Daily Word local notification generator.
 * Invoked by scripts/setup-android-native.mjs after `npx cap sync android`.
 */
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Home screen widgets are temporarily disabled by default until redesigned;
// set TALK_ENABLE_WIDGETS=1 (or flip to true) to re-expose them in AndroidManifest.xml.
export const ANDROID_WIDGETS_ENABLED = process.env.TALK_ENABLE_WIDGETS === "1";

async function writeTextFile(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}

export function patchWidgetManifest(manifest, { enableWidgets = ANDROID_WIDGETS_ENABLED } = {}) {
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
  const widgetSpecs = [
    ["TalkDailyCompactWidgetProvider", "@string/widget_daily_compact_label", "@xml/talk_daily_compact_widget_info"],
    ["TalkDailyWidgetProvider", "@string/widget_daily_label", "@xml/talk_daily_widget_info"],
    ["TalkWordbookCompactWidgetProvider", "@string/widget_wordbook_compact_label", "@xml/talk_wordbook_compact_widget_info"],
    ["TalkWordbookWidgetProvider", "@string/widget_wordbook_label", "@xml/talk_wordbook_widget_info"]
  ];
  if (enableWidgets) {
    for (const [cls, label, xmlRes] of widgetSpecs) {
      if (!out.includes(cls)) {
        declarations.push(`
        <receiver
            android:name=".${cls}"
            android:label="${label}"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="${xmlRes}" />
        </receiver>`);
      }
    }
    if (!out.includes("TalkWordbookWidgetService")) {
      declarations.push(`
        <service
            android:name=".TalkWordbookWidgetService"
            android:permission="android.permission.BIND_REMOTEVIEWS"
            android:exported="false" />`);
    }
    if (!out.includes("TalkWordbookConfigActivity")) {
      declarations.push(`
        <activity
            android:name=".TalkWordbookConfigActivity"
            android:label="@string/widget_wordbook_config_title"
            android:exported="true"
            android:excludeFromRecents="true"
            android:taskAffinity=""
            android:theme="@android:style/Theme.DeviceDefault.Dialog.NoActionBar">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" />
            </intent-filter>
        </activity>`);
    }
    if (!out.includes("TalkWordbookRouterActivity")) {
      declarations.push(`
        <activity
            android:name=".TalkWordbookRouterActivity"
            android:exported="false"
            android:excludeFromRecents="true"
            android:noHistory="true"
            android:taskAffinity=""
            android:theme="@android:style/Theme.Translucent.NoTitleBar" />`);
    }
  } else {
    // Strip any previously injected widget components when re-running with widgets disabled.
    out = out
      .replace(/\s*<receiver\b[^>]*Talk(?:Daily|Wordbook)(?:Compact)?WidgetProvider[\s\S]*?<\/receiver>/g, "")
      .replace(/\s*<service\b[^>]*TalkWordbookWidgetService[^>]*\/>/g, "")
      .replace(/\s*<activity\b[^>]*TalkWordbookConfigActivity[\s\S]*?<\/activity>/g, "")
      .replace(/\s*<activity\b[^>]*TalkWordbookRouterActivity[^>]*\/>/g, "");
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
  const nodpiDir = path.join(resDir, "drawable-nodpi");
  await mkdir(nodpiDir, { recursive: true });
  for (const name of [
    "preview_daily_2x2.png",
    "preview_daily_4x2.png",
    "preview_wordbook_2x2.png",
    "preview_wordbook_4x2.png"
  ]) {
    const src = path.join(ROOT, "icons/android/widgets", name);
    if (existsSync(src)) await copyFile(src, path.join(nodpiDir, name));
  }

  await writeTextFile(
    path.join(resDir, "values/talk_widget_strings.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="widget_daily_compact_label">talk. 每日一词</string>
    <string name="widget_daily_compact_desc">每天一个固定词条，轻量伴读，轻点直达详情</string>
    <string name="widget_daily_label">talk. 每日词句</string>
    <string name="widget_daily_desc">每日一词 / 每日一句，克制现代排版，轻点直达</string>
    <string name="widget_wordbook_compact_label">talk. 词册卡片 (2×2)</string>
    <string name="widget_wordbook_compact_desc">绑定一本词册，直接上下滑动翻词，长按或点书名换册</string>
    <string name="widget_wordbook_label">talk. 词册卡片 (4×2)</string>
    <string name="widget_wordbook_desc">绑定一本词册，大字卡片直接上下滑动背词，长按或点书名换册</string>
    <string name="widget_wordbook_config_title">选择绑定词册</string>
</resources>
`
  );

  await writeTextFile(
    path.join(resDir, "drawable/bg_widget_card.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#FFFFFFFF" />
    <corners android:radius="24dp" />
</shape>
`
  );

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
    path.join(resDir, "xml/talk_daily_compact_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="110dp"
    android:minHeight="110dp"
    android:targetCellWidth="2"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="none"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_daily_compact"
    android:previewImage="@drawable/preview_daily_2x2"
    android:previewLayout="@layout/widget_talk_daily_compact"
    android:description="@string/widget_daily_compact_desc" />
`
  );

  await writeTextFile(
    path.join(resDir, "xml/talk_daily_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="none"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_daily"
    android:previewImage="@drawable/preview_daily_4x2"
    android:previewLayout="@layout/widget_talk_daily"
    android:description="@string/widget_daily_desc" />
`
  );

  await writeTextFile(
    path.join(resDir, "xml/talk_wordbook_compact_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="110dp"
    android:minHeight="110dp"
    android:targetCellWidth="2"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="none"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_wordbook_compact"
    android:previewImage="@drawable/preview_wordbook_2x2"
    android:configure="app.wundermiku.talk.TalkWordbookConfigActivity"
    android:widgetFeatures="reconfigurable|configuration_optional"
    android:description="@string/widget_wordbook_compact_desc" />
`
  );

  await writeTextFile(
    path.join(resDir, "xml/talk_wordbook_widget_info.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:resizeMode="none"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_talk_wordbook"
    android:previewImage="@drawable/preview_wordbook_4x2"
    android:configure="app.wundermiku.talk.TalkWordbookConfigActivity"
    android:widgetFeatures="reconfigurable|configuration_optional"
    android:description="@string/widget_wordbook_desc" />
`
  );
}

async function writeDailyLayouts(resDir) {
  await writeTextFile(
    path.join(resDir, "layout/widget_talk_daily_compact.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <FrameLayout
        android:id="@+id/widget_card_shell"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:layout_gravity="center">

        <ImageView
            android:id="@+id/widget_bg"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:scaleType="fitXY"
            android:src="@drawable/bg_widget_card" />

        <LinearLayout
            android:id="@+id/widget_body"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:orientation="vertical"
            android:paddingStart="15dp"
            android:paddingTop="13dp"
            android:paddingEnd="15dp"
            android:paddingBottom="13dp">

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:gravity="center_vertical"
                android:orientation="horizontal">

                <TextView
                    android:id="@+id/widget_mode_label"
                    android:layout_width="0dp"
                    android:layout_height="wrap_content"
                    android:layout_weight="1"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:text="今日一词"
                    android:textSize="11.5sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/widget_date"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:fontFamily="monospace"
                    android:fontFeatureSettings="tnum"
                    android:maxLines="1"
                    android:text="12.14"
                    android:textSize="10.5sp" />
            </LinearLayout>

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="0dp"
                android:layout_weight="1"
                android:gravity="center_vertical"
                android:orientation="vertical"
                android:paddingTop="3dp">

                <TextView
                    android:id="@+id/widget_title"
                    android:layout_width="match_parent"
                    android:layout_height="38dp"
                    android:autoSizeMaxTextSize="30sp"
                    android:autoSizeMinTextSize="14sp"
                    android:autoSizeStepGranularity="1sp"
                    android:autoSizeTextType="uniform"
                    android:ellipsize="end"
                    android:fontFamily="serif"
                    android:gravity="center_vertical|start"
                    android:includeFontPadding="false"
                    android:letterSpacing="-0.025"
                    android:maxLines="1"
                    android:text="serendipity"
                    android:textSize="30sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/widget_title_multi"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:ellipsize="end"
                    android:fontFamily="serif"
                    android:includeFontPadding="false"
                    android:letterSpacing="-0.025"
                    android:lineSpacingMultiplier="1.08"
                    android:maxLines="2"
                    android:textSize="21sp"
                    android:textStyle="bold"
                    android:visibility="gone" />

                <TextView
                    android:id="@+id/widget_sub"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="3dp"
                    android:ellipsize="end"
                    android:fontFamily="monospace"
                    android:maxLines="1"
                    android:text="/ˌser.ənˈdɪp.ə.ti/"
                    android:textSize="11.5sp" />

                <TextView
                    android:id="@+id/widget_meaning"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="5dp"
                    android:ellipsize="end"
                    android:lineSpacingMultiplier="1.22"
                    android:maxLines="2"
                    android:text="意外发现美好事物的运气"
                    android:textSize="14.5sp" />
            </LinearLayout>
        </LinearLayout>
    </FrameLayout>
</FrameLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_daily.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <ImageView
        android:id="@+id/widget_bg"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingStart="20dp"
        android:paddingTop="14dp"
        android:paddingEnd="20dp"
        android:paddingBottom="12dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <LinearLayout
                android:id="@+id/widget_mode_btn"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:gravity="center_vertical"
                android:orientation="horizontal"
                android:paddingTop="1dp"
                android:paddingEnd="8dp"
                android:paddingBottom="1dp">

                <TextView
                    android:id="@+id/widget_mode_label"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="今日一词"
                    android:textSize="12sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/widget_badge"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="8dp"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:text="词册回顾"
                    android:textSize="11sp" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_date"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:fontFamily="monospace"
                android:fontFeatureSettings="tnum"
                android:maxLines="1"
                android:text="12.14"
                android:textSize="11sp" />
        </LinearLayout>

        <LinearLayout
            android:id="@+id/widget_body"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingTop="2dp"
            android:paddingBottom="2dp">

            <ImageView
                android:id="@+id/widget_quote_bar"
                android:layout_width="2.5dp"
                android:layout_height="match_parent"
                android:layout_marginTop="6dp"
                android:layout_marginEnd="12dp"
                android:layout_marginBottom="6dp"
                android:scaleType="fitXY"
                android:src="@android:color/white"
                android:visibility="gone" />

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/widget_title"
                    android:layout_width="match_parent"
                    android:layout_height="44dp"
                    android:autoSizeMaxTextSize="38sp"
                    android:autoSizeMinTextSize="18sp"
                    android:autoSizeStepGranularity="1sp"
                    android:autoSizeTextType="uniform"
                    android:ellipsize="end"
                    android:fontFamily="serif"
                    android:gravity="center_vertical|start"
                    android:includeFontPadding="false"
                    android:letterSpacing="-0.025"
                    android:maxLines="1"
                    android:text="serendipity"
                    android:textSize="38sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/widget_title_multi"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:ellipsize="end"
                    android:fontFamily="serif"
                    android:includeFontPadding="false"
                    android:letterSpacing="-0.025"
                    android:lineSpacingMultiplier="1.12"
                    android:maxLines="3"
                    android:textSize="21sp"
                    android:textStyle="bold"
                    android:visibility="gone" />

                <TextView
                    android:id="@+id/widget_sub"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="3dp"
                    android:ellipsize="end"
                    android:fontFamily="monospace"
                    android:maxLines="1"
                    android:text="/ˌser.ənˈdɪp.ə.ti/ · n."
                    android:textSize="13sp" />

                <TextView
                    android:id="@+id/widget_meaning"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="5dp"
                    android:ellipsize="end"
                    android:lineSpacingMultiplier="1.22"
                    android:maxLines="2"
                    android:text="意外发现美好事物的运气"
                    android:textSize="16.5sp" />
            </LinearLayout>
        </LinearLayout>

        <TextView
            android:id="@+id/widget_stats"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:fontFamily="monospace"
            android:fontFeatureSettings="tnum"
            android:maxLines="1"
            android:paddingTop="3dp"
            android:textSize="11sp"
            android:visibility="gone" />
    </LinearLayout>
</FrameLayout>
`
  );
}

async function writeWordbookLayouts(resDir) {
  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook_compact.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <FrameLayout
        android:id="@+id/widget_card_shell"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:layout_gravity="center">

        <ImageView
            android:id="@+id/widget_wb_bg"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:scaleType="fitXY"
            android:src="@drawable/bg_widget_card" />

        <ListView
            android:id="@+id/widget_wb_list"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:layout_marginTop="4dp"
            android:layout_marginBottom="4dp"
            android:divider="@android:color/transparent"
            android:dividerHeight="0dp"
            android:fadingEdgeLength="14dp"
            android:requiresFadingEdge="vertical"
            android:scrollbars="none" />

        <LinearLayout
            android:id="@+id/widget_wb_empty"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:orientation="vertical"
            android:paddingStart="15dp"
            android:paddingTop="13dp"
            android:paddingEnd="15dp"
            android:paddingBottom="13dp">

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
                    android:orientation="horizontal"
                    android:paddingTop="1dp"
                    android:paddingEnd="8dp"
                    android:paddingBottom="1dp">

                    <TextView
                        android:id="@+id/widget_wb_title"
                        android:layout_width="match_parent"
                        android:layout_height="wrap_content"
                        android:ellipsize="end"
                        android:maxLines="1"
                        android:text="密集书库 ▾"
                        android:textSize="11.5sp"
                        android:textStyle="bold" />
                </LinearLayout>

                <TextView
                    android:id="@+id/widget_wb_count"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:fontFamily="monospace"
                    android:fontFeatureSettings="tnum"
                    android:maxLines="1"
                    android:paddingStart="6dp"
                    android:text="0"
                    android:textSize="10.5sp" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_wb_empty_text"
                android:layout_width="match_parent"
                android:layout_height="0dp"
                android:layout_weight="1"
                android:gravity="center"
                android:text="暂无词条"
                android:textSize="13.5sp" />
        </LinearLayout>
    </FrameLayout>
</FrameLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <ImageView
        android:id="@+id/widget_wb_bg"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:scaleType="fitXY"
        android:src="@drawable/bg_widget_card" />

    <ListView
        android:id="@+id/widget_wb_list"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:layout_marginTop="4dp"
        android:layout_marginBottom="4dp"
        android:divider="@android:color/transparent"
        android:dividerHeight="0dp"
        android:fadingEdgeLength="16dp"
        android:requiresFadingEdge="vertical"
        android:scrollbars="none" />

    <LinearLayout
        android:id="@+id/widget_wb_empty"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingStart="20dp"
        android:paddingTop="14dp"
        android:paddingEnd="20dp"
        android:paddingBottom="14dp">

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
                android:orientation="horizontal"
                android:paddingTop="1dp"
                android:paddingEnd="8dp"
                android:paddingBottom="1dp">

                <TextView
                    android:id="@+id/widget_wb_title"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:text="密集书库 ▾"
                    android:textSize="12sp"
                    android:textStyle="bold" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_wb_count"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:fontFamily="monospace"
                android:fontFeatureSettings="tnum"
                android:maxLines="1"
                android:paddingStart="8dp"
                android:text="0"
                android:textSize="11sp" />
        </LinearLayout>

        <TextView
            android:id="@+id/widget_wb_empty_text"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center"
            android:text="打开 talk. 收藏词条即可在此滑动背词"
            android:textSize="14sp" />
    </LinearLayout>
</FrameLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook_item_compact.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_wb_item_root"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:minHeight="110dp"
    android:orientation="vertical"
    android:paddingStart="15dp"
    android:paddingTop="9dp"
    android:paddingEnd="15dp"
    android:paddingBottom="9dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <LinearLayout
            android:id="@+id/widget_wb_item_book_btn"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="horizontal"
            android:paddingTop="1dp"
            android:paddingEnd="6dp"
            android:paddingBottom="1dp">

            <TextView
                android:id="@+id/widget_wb_item_book"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="密集书库 ▾"
                android:textSize="11.5sp"
                android:textStyle="bold" />
        </LinearLayout>

        <TextView
            android:id="@+id/widget_wb_item_num"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:fontFamily="monospace"
            android:fontFeatureSettings="tnum"
            android:maxLines="1"
            android:paddingStart="6dp"
            android:paddingTop="1dp"
            android:paddingBottom="1dp"
            android:text="01/24"
            android:textSize="10.5sp" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/widget_wb_item_body"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:gravity="center_vertical"
        android:orientation="vertical"
        android:paddingTop="3dp">

        <TextView
            android:id="@+id/widget_wb_item_term"
            android:layout_width="match_parent"
            android:layout_height="38dp"
            android:autoSizeMaxTextSize="30sp"
            android:autoSizeMinTextSize="14sp"
            android:autoSizeStepGranularity="1sp"
            android:autoSizeTextType="uniform"
            android:ellipsize="end"
            android:fontFamily="serif"
            android:gravity="center_vertical|start"
            android:includeFontPadding="false"
            android:letterSpacing="-0.025"
            android:maxLines="1"
            android:text="luminous"
            android:textSize="30sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/widget_wb_item_term_multi"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:fontFamily="serif"
            android:includeFontPadding="false"
            android:letterSpacing="-0.025"
            android:lineSpacingMultiplier="1.08"
            android:maxLines="2"
            android:textSize="21sp"
            android:textStyle="bold"
            android:visibility="gone" />

        <TextView
            android:id="@+id/widget_wb_item_meta"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="3dp"
            android:ellipsize="end"
            android:fontFamily="monospace"
            android:maxLines="1"
            android:textSize="11.5sp" />

        <TextView
            android:id="@+id/widget_wb_item_meaning"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="5dp"
            android:ellipsize="end"
            android:lineSpacingMultiplier="1.22"
            android:maxLines="2"
            android:textSize="14.5sp" />
    </LinearLayout>
</LinearLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook_item.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_wb_item_root"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:minHeight="160dp"
    android:orientation="vertical"
    android:paddingStart="20dp"
    android:paddingTop="10dp"
    android:paddingEnd="20dp"
    android:paddingBottom="10dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <LinearLayout
            android:id="@+id/widget_wb_item_book_btn"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="horizontal"
            android:paddingTop="1dp"
            android:paddingEnd="8dp"
            android:paddingBottom="1dp">

            <TextView
                android:id="@+id/widget_wb_item_book"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="密集书库 ▾"
                android:textSize="12sp"
                android:textStyle="bold" />
        </LinearLayout>

        <TextView
            android:id="@+id/widget_wb_item_num"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:fontFamily="monospace"
            android:fontFeatureSettings="tnum"
            android:maxLines="1"
            android:paddingStart="8dp"
            android:paddingTop="1dp"
            android:paddingBottom="1dp"
            android:text="01 / 24"
            android:textSize="11sp" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/widget_wb_item_body"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:gravity="center_vertical"
        android:orientation="vertical"
        android:paddingTop="2dp">

        <TextView
            android:id="@+id/widget_wb_item_term"
            android:layout_width="match_parent"
            android:layout_height="46dp"
            android:autoSizeMaxTextSize="40sp"
            android:autoSizeMinTextSize="18sp"
            android:autoSizeStepGranularity="1sp"
            android:autoSizeTextType="uniform"
            android:ellipsize="end"
            android:fontFamily="serif"
            android:gravity="center_vertical|start"
            android:includeFontPadding="false"
            android:letterSpacing="-0.025"
            android:maxLines="1"
            android:text="ephemeral"
            android:textSize="40sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/widget_wb_item_term_multi"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:fontFamily="serif"
            android:includeFontPadding="false"
            android:letterSpacing="-0.025"
            android:lineSpacingMultiplier="1.08"
            android:maxLines="2"
            android:textSize="28sp"
            android:textStyle="bold"
            android:visibility="gone" />

        <TextView
            android:id="@+id/widget_wb_item_meta"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="4dp"
            android:ellipsize="end"
            android:fontFamily="monospace"
            android:maxLines="1"
            android:textSize="13.5sp" />

        <TextView
            android:id="@+id/widget_wb_item_meaning"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:ellipsize="end"
            android:lineSpacingMultiplier="1.22"
            android:maxLines="2"
            android:textSize="17sp" />
    </LinearLayout>
</LinearLayout>
`
  );

  await writeTextFile(
    path.join(resDir, "layout/widget_talk_wordbook_loading.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="160dp" />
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
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TalkWidgetStore {
    private static final String PREFS = "talk_widget_prefs";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_MODE = "daily_mode";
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
        public final int inkSoft;
        public final int muted;
        public final int accent;
        public final int accentBg;
        public final int border;
        public final boolean isDark;

        ThemeColors(int bg, int card, int ink, int inkSoft, int muted, int accent, int accentBg, int border, boolean isDark) {
            this.bg = bg;
            this.card = card;
            this.ink = ink;
            this.inkSoft = inkSoft;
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
            parseColorSafe(t.optString("bg", "#f5f2ea"), "#f5f2ea"),
            parseColorSafe(t.optString("card", "#fbf9f3"), "#fbf9f3"),
            parseColorSafe(t.optString("ink", "#171813"), "#171813"),
            parseColorSafe(t.optString("inkSoft", "#42433b"), "#42433b"),
            parseColorSafe(t.optString("muted", "#7c7d73"), "#7c7d73"),
            parseColorSafe(t.optString("accent", "#4e6800"), "#4e6800"),
            parseColorSafe(t.optString("accentBg", "#e8f3b5"), "#e8f3b5"),
            parseColorSafe(t.optString("border", "#e2ddd0"), "#e2ddd0"),
            t.optBoolean("isDark", false)
        );
    }

    public static String getTodayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static String getShortDateLabel() {
        return new SimpleDateFormat("MM.dd", Locale.US).format(new Date());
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

    private static JSONArray fallbackWords() {
        JSONArray arr = new JSONArray();
        try {
            arr.put(new JSONObject().put("word", "serendipity").put("phonetic", "/ˌser.ənˈdɪp.ə.ti/").put("pos", "n.")
                .put("meaning", "意外发现美好事物的运气").put("example", "Finding a quiet café on a rainy street was pure serendipity.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "ephemeral").put("phonetic", "/ɪˈfem.ər.əl/").put("pos", "adj.")
                .put("meaning", "转瞬即逝的；短暂而珍贵的").put("example", "Twilight is an ephemeral truce between daylight and dark.").put("badge", "今日词条"));
            arr.put(new JSONObject().put("word", "resilient").put("phonetic", "/rɪˈzɪl.i.ənt/").put("pos", "adj.")
                .put("meaning", "有韧性的；能迅速复原的").put("example", "Small habits make attention surprisingly resilient.").put("badge", "今日词条"));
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
            arr.put(new JSONObject().put("id", "planet-guests").put("kind", "sentence")
                .put("en", "We are all ephemeral guests on a planet that will outlast us.")
                .put("query", "We are all ephemeral guests on a planet that will outlast us.")
                .put("zh", "我们都是这颗终将比我们长久的星球上的短暂过客。"));
            arr.put(new JSONObject().put("id", "resilient-hope").put("kind", "sentence")
                .put("en", "Hope is not a prediction; it is a quiet refusal to surrender attention.")
                .put("query", "Hope is not a prediction; it is a quiet refusal to surrender attention.")
                .put("zh", "希望不是预言，而是拒绝放弃关注的安静坚持。"));
            arr.put(new JSONObject().put("id", "science-serendipity").put("kind", "sentence")
                .put("en", "In science, serendipity often disguises itself as an inconvenient anomaly.")
                .put("query", "In science, serendipity often disguises itself as an inconvenient anomaly.")
                .put("zh", "在科学中，意外的发现往往伪装成一个棘手的异常现象。"));
        } catch (Exception ignored) { }
        return arr;
    }

    public static JSONObject getTodayWord(Context ctx) {
        JSONObject snap = getSnapshot(ctx);
        JSONArray sched = snap.optJSONArray("dailySchedule");
        String today = getTodayKey();
        if (sched != null && sched.length() > 0) {
            for (int i = 0; i < sched.length(); i++) {
                JSONObject item = sched.optJSONObject(i);
                if (item != null && today.equals(item.optString("dateKey", ""))) return item;
            }
            int idx = Math.abs(Calendar.getInstance().get(Calendar.DAY_OF_YEAR)) % sched.length();
            JSONObject fallbackItem = sched.optJSONObject(idx);
            if (fallbackItem != null) return fallbackItem;
        }
        JSONArray fw = fallbackWords();
        int idx = Math.abs(Calendar.getInstance().get(Calendar.DAY_OF_YEAR)) % fw.length();
        JSONObject res = fw.optJSONObject(idx);
        return res != null ? res : new JSONObject();
    }

    public static JSONObject getTodayQuote(Context ctx) {
        JSONArray quotes = getSnapshot(ctx).optJSONArray("quotes");
        if (quotes == null || quotes.length() == 0) quotes = fallbackQuotes();
        int idx = Math.abs(Calendar.getInstance().get(Calendar.DAY_OF_YEAR)) % quotes.length();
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
                for (Class<?> cls : new Class<?>[] { TalkWordbookWidgetProvider.class, TalkWordbookCompactWidgetProvider.class }) {
                    int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, cls));
                    for (int id : ids) ed.putString("wb_book_" + id, clean);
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
        prefs(ctx).edit().putString("wb_book_" + widgetId, clean).apply();
    }

    public static void clearWidgetState(Context ctx, int widgetId) {
        prefs(ctx).edit().remove("wb_book_" + widgetId).apply();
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

    public static String getStatsLine(Context ctx) {
        JSONObject st = getSnapshot(ctx).optJSONObject("stats");
        if (st == null) return "";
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

    public static float[] resolveWidgetSizeDp(Context ctx, AppWidgetManager mgr, int widgetId) {
        float w = 0f;
        float h = 0f;
        try {
            Bundle opts = mgr != null ? mgr.getAppWidgetOptions(widgetId) : null;
            if (opts != null) {
                boolean isLand = ctx != null
                    && ctx.getResources() != null
                    && ctx.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    ArrayList<SizeF> sizes = opts.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
                    if (sizes != null && !sizes.isEmpty()) {
                        SizeF picked = sizes.get(0);
                        for (SizeF s : sizes) {
                            if (s == null || s.getWidth() <= 0f || s.getHeight() <= 0f) continue;
                            if (isLand) {
                                if (s.getWidth() >= picked.getWidth()) picked = s;
                            } else {
                                if (s.getHeight() >= picked.getHeight()) picked = s;
                            }
                        }
                        if (picked != null && picked.getWidth() > 0f && picked.getHeight() > 0f) {
                            w = picked.getWidth();
                            h = picked.getHeight();
                        }
                    }
                }
                if (w <= 0f || h <= 0f) {
                    int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                    int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
                    int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                    int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
                    w = isLand ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : maxW);
                    h = isLand ? (minH > 0 ? minH : maxH) : (maxH > 0 ? maxH : minH);
                }
            }
        } catch (Exception ignored) { }
        return new float[] { w, h };
    }

    public static float resolveSquareSideDp(Context ctx, AppWidgetManager mgr, int widgetId) {
        float[] sz = resolveWidgetSizeDp(ctx, mgr, widgetId);
        if (sz[0] > 0f && sz[1] > 0f) {
            return Math.max(110f, Math.min(sz[0], sz[1]));
        }
        return 0f;
    }

    public static void refreshAllWidgets(Context ctx) {
        TalkDailyWidgetProvider.updateAll(ctx);
        TalkDailyCompactWidgetProvider.updateAll(ctx);
        TalkWordbookWidgetProvider.updateAll(ctx);
        TalkWordbookCompactWidgetProvider.updateAll(ctx);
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
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TalkDailyWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_MODE = "app.wundermiku.talk.WIDGET_TOGGLE_DAILY_MODE";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String act = intent != null ? intent.getAction() : "";
        if (ACTION_TOGGLE_MODE.equals(act)) {
            TalkWidgetStore.toggleDailyMode(context);
            updateAll(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context));
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkDailyWidgetProvider.class));
        for (int id : ids) {
            mgr.updateAppWidget(id, buildRemoteViews(context));
        }
    }

    private static PendingIntent toggleBroadcast(Context context) {
        Intent i = new Intent(context, TalkDailyWidgetProvider.class);
        i.setAction(ACTION_TOGGLE_MODE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, 101, i, flags);
    }

    public static RemoteViews buildRemoteViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_talk_daily);
        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(context);
        String mode = TalkWidgetStore.getDailyMode(context);
        String lang = TalkWidgetStore.getLang(context);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        views.setInt(R.id.widget_bg, "setColorFilter", c.bg);
        views.setTextColor(R.id.widget_mode_label, c.accent);
        views.setTextColor(R.id.widget_badge, c.muted);
        views.setTextColor(R.id.widget_date, c.muted);
        views.setInt(R.id.widget_quote_bar, "setColorFilter", c.accent);
        views.setTextColor(R.id.widget_title, c.ink);
        views.setTextColor(R.id.widget_title_multi, c.ink);
        views.setTextColor(R.id.widget_sub, c.muted);
        views.setTextColor(R.id.widget_meaning, c.inkSoft);
        views.setTextColor(R.id.widget_stats, c.muted);
        views.setTextViewText(R.id.widget_date, TalkWidgetStore.getShortDateLabel());

        String openUrl;
        if ("quote".equals(mode)) {
            JSONObject q = TalkWidgetStore.getTodayQuote(context);
            String en = q.optString("en", "Attention is the quiet craft of noticing what others hurry past.");
            String query = q.optString("query", en);
            String zh = q.optString("zh", "");
            String qId = q.optString("id", "");
            String qKind = "word".equals(q.optString("kind", "")) && !qId.isEmpty() ? "word" : "sentence";

            views.setTextViewText(R.id.widget_mode_label, isEn ? "Daily Quote" : "每日一句");
            views.setTextViewText(R.id.widget_badge, "vault".equals(q.optString("source", "")) ? (isEn ? "Vault" : "句本") : "");
            views.setViewVisibility(R.id.widget_quote_bar, View.VISIBLE);
            views.setViewVisibility(R.id.widget_title, View.GONE);
            views.setViewVisibility(R.id.widget_title_multi, View.VISIBLE);
            views.setTextViewText(R.id.widget_title_multi, en);
            views.setTextViewTextSize(R.id.widget_title_multi, TypedValue.COMPLEX_UNIT_SP, en.length() <= 64 ? 21f : 18f);
            views.setViewVisibility(R.id.widget_sub, View.GONE);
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
            JSONObject w = TalkWidgetStore.getTodayWord(context);
            String word = w.optString("word", "serendipity");
            String phonetic = w.optString("phonetic", "");
            String pos = w.optString("pos", "");
            String meaning = w.optString("meaning", "");
            String rawBadge = w.optString("badge", "");
            String cleanBadge = ("今日词条".equals(rawBadge) || "Word of the day".equals(rawBadge)) ? "" : rawBadge;

            views.setTextViewText(R.id.widget_mode_label, isEn ? "Word of the day" : "今日一词");
            views.setTextViewText(R.id.widget_badge, cleanBadge);
            views.setViewVisibility(R.id.widget_quote_bar, View.GONE);

            boolean isPhrase = word.contains(" ");
            if (isPhrase) {
                views.setViewVisibility(R.id.widget_title, View.GONE);
                views.setViewVisibility(R.id.widget_title_multi, View.VISIBLE);
                views.setTextViewText(R.id.widget_title_multi, word);
                views.setTextViewTextSize(R.id.widget_title_multi, TypedValue.COMPLEX_UNIT_SP, word.length() <= 18 ? 27f : 22f);
            } else {
                views.setViewVisibility(R.id.widget_title_multi, View.GONE);
                views.setViewVisibility(R.id.widget_title, View.VISIBLE);
                views.setTextViewText(R.id.widget_title, word);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                    float titleSp = word.length() <= 11 ? 38f : (word.length() <= 17 ? 30f : 24f);
                    views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, titleSp);
                }
            }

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
            openUrl = TalkWidgetStore.buildOpenUrl(context, "word", word, "", "");
        }

        String stats = TalkWidgetStore.getStatsLine(context);
        if (!stats.isEmpty()) {
            views.setTextViewText(R.id.widget_stats, stats);
            views.setViewVisibility(R.id.widget_stats, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.widget_stats, View.GONE);
        }

        views.setOnClickPendingIntent(R.id.widget_mode_btn, toggleBroadcast(context));
        views.setOnClickPendingIntent(R.id.widget_body, TalkWidgetStore.buildActivityPendingIntent(context, 103, openUrl));
        views.setOnClickPendingIntent(
            R.id.widget_stats,
            TalkWidgetStore.buildActivityPendingIntent(context, 104, TalkWidgetStore.buildOpenUrl(context, "home", "", "", ""))
        );
        return views;
    }
}
`;

const TALK_DAILY_COMPACT_WIDGET_PROVIDER_JAVA = `package app.wundermiku.talk;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TalkDailyCompactWidgetProvider extends AppWidgetProvider {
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
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkDailyCompactWidgetProvider.class));
        for (int id : ids) {
            mgr.updateAppWidget(id, buildRemoteViews(context, mgr, id));
        }
    }

    public static RemoteViews buildRemoteViews(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_talk_daily_compact);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            float sideDp = TalkWidgetStore.resolveSquareSideDp(context, mgr, widgetId);
            if (sideDp > 0f) {
                views.setViewLayoutWidth(R.id.widget_card_shell, sideDp, TypedValue.COMPLEX_UNIT_DIP);
                views.setViewLayoutHeight(R.id.widget_card_shell, sideDp, TypedValue.COMPLEX_UNIT_DIP);
            }
        }
        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(context);
        String lang = TalkWidgetStore.getLang(context);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        JSONObject w = TalkWidgetStore.getTodayWord(context);
        String word = w.optString("word", "serendipity");
        String phonetic = w.optString("phonetic", "");
        String meaning = w.optString("meaning", "");

        views.setInt(R.id.widget_bg, "setColorFilter", c.bg);
        views.setTextColor(R.id.widget_mode_label, c.accent);
        views.setTextColor(R.id.widget_date, c.muted);
        views.setTextColor(R.id.widget_title, c.ink);
        views.setTextColor(R.id.widget_title_multi, c.ink);
        views.setTextColor(R.id.widget_sub, c.muted);
        views.setTextColor(R.id.widget_meaning, c.inkSoft);

        views.setTextViewText(R.id.widget_mode_label, isEn ? "Today" : "今日一词");
        views.setTextViewText(R.id.widget_date, TalkWidgetStore.getShortDateLabel());

        if (word.contains(" ")) {
            views.setViewVisibility(R.id.widget_title, View.GONE);
            views.setViewVisibility(R.id.widget_title_multi, View.VISIBLE);
            views.setTextViewText(R.id.widget_title_multi, word);
            views.setTextViewTextSize(R.id.widget_title_multi, TypedValue.COMPLEX_UNIT_SP, word.length() <= 14 ? 22f : 18.5f);
        } else {
            views.setViewVisibility(R.id.widget_title_multi, View.GONE);
            views.setViewVisibility(R.id.widget_title, View.VISIBLE);
            views.setTextViewText(R.id.widget_title, word);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                float titleSp = word.length() <= 9 ? 31f : (word.length() <= 14 ? 24f : 18f);
                views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, titleSp);
            }
        }

        if (!phonetic.isEmpty()) {
            views.setTextViewText(R.id.widget_sub, phonetic);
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

        views.setOnClickPendingIntent(
            R.id.widget_body,
            TalkWidgetStore.buildActivityPendingIntent(context, 121, TalkWidgetStore.buildOpenUrl(context, "word", word, "", ""))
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
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TalkWordbookWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, id, false);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        updateSingleWidget(context, appWidgetManager, appWidgetId, false);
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
            updateSingleWidget(context, mgr, id, false);
        }
    }

    private static PendingIntent configActivityIntent(Context context, int widgetId, int reqCode) {
        Intent i = new Intent(context, TalkWordbookConfigActivity.class);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(context, reqCode, i, flags);
    }

    private static int resolveListHeightDp(Context context, AppWidgetManager mgr, int widgetId, float squareSideDp) {
        if (squareSideDp > 0f) {
            return Math.max(108, Math.round(squareSideDp) - 8);
        }
        float[] sz = TalkWidgetStore.resolveWidgetSizeDp(context, mgr, widgetId);
        float widgetHeightDp = sz[1] > 0f ? sz[1] : 168f;
        return Math.max(108, Math.round(widgetHeightDp) - 8);
    }

    public static void updateSingleWidget(Context context, AppWidgetManager mgr, int widgetId, boolean compact) {
        int layoutId = compact ? R.layout.widget_talk_wordbook_compact : R.layout.widget_talk_wordbook;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        float squareSideDp = 0f;
        if (compact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            squareSideDp = TalkWidgetStore.resolveSquareSideDp(context, mgr, widgetId);
            if (squareSideDp > 0f) {
                views.setViewLayoutWidth(R.id.widget_card_shell, squareSideDp, TypedValue.COMPLEX_UNIT_DIP);
                views.setViewLayoutHeight(R.id.widget_card_shell, squareSideDp, TypedValue.COMPLEX_UNIT_DIP);
            }
        }
        TalkWidgetStore.ThemeColors c = TalkWidgetStore.getThemeColors(context);
        String lang = TalkWidgetStore.getLang(context);
        boolean isEn = "en".equals(lang) || "pure-en".equals(lang);

        JSONObject book = TalkWidgetStore.getBookForWidget(context, widgetId);
        String bookId = book.optString("id", "builtin-featured");
        String bookName = book.optString("name", isEn ? "Featured Deck" : "精选示例词册");

        views.setInt(R.id.widget_wb_bg, "setColorFilter", c.bg);
        views.setTextColor(R.id.widget_wb_title, c.accent);
        views.setTextColor(R.id.widget_wb_count, c.muted);
        views.setTextColor(R.id.widget_wb_empty_text, c.muted);
        views.setTextViewText(R.id.widget_wb_title, bookName + " ▾");
        views.setTextViewText(R.id.widget_wb_count, "0");
        views.setTextViewText(
            R.id.widget_wb_empty_text,
            isEn ? (compact ? "No words yet" : "Save words in talk. to swipe here") : (compact ? "暂无词条" : "打开 talk. 收藏词条即可在此滑动背词")
        );

        int listHeightDp = resolveListHeightDp(context, mgr, widgetId, squareSideDp);
        Intent svcIntent = new Intent(context, TalkWordbookWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        svcIntent.putExtra("talk_wb_compact", compact);
        svcIntent.putExtra("talk_wb_item_height_dp", listHeightDp);
        svcIntent.setData(Uri.parse("talkwidget://wb/" + widgetId + "/" + (compact ? "compact" : "wide") + "/" + listHeightDp));
        views.setRemoteAdapter(R.id.widget_wb_list, svcIntent);
        views.setEmptyView(R.id.widget_wb_list, R.id.widget_wb_empty);

        int baseReq = Math.max(1, widgetId) * 10;
        // Android 14 requires explicit ComponentName whenever PendingIntent uses FLAG_MUTABLE.
        Intent itemTemplate = new Intent(context, TalkWordbookRouterActivity.class);
        itemTemplate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        int mutFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) mutFlags |= PendingIntent.FLAG_MUTABLE;
        views.setPendingIntentTemplate(R.id.widget_wb_list, PendingIntent.getActivity(context, baseReq + 3, itemTemplate, mutFlags));

        views.setOnClickPendingIntent(R.id.widget_wb_book_btn, configActivityIntent(context, widgetId, baseReq + 1));
        views.setOnClickPendingIntent(
            R.id.widget_wb_count,
            TalkWidgetStore.buildActivityPendingIntent(context, baseReq + 2, TalkWidgetStore.buildOpenUrl(context, "wordbook", "", "", bookId))
        );

        mgr.updateAppWidget(widgetId, views);
        mgr.notifyAppWidgetViewDataChanged(widgetId, R.id.widget_wb_list);
    }
}
`;

const TALK_WORDBOOK_COMPACT_WIDGET_PROVIDER_JAVA = `package app.wundermiku.talk;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;

public class TalkWordbookCompactWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            TalkWordbookWidgetProvider.updateSingleWidget(context, appWidgetManager, id, true);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        TalkWordbookWidgetProvider.updateSingleWidget(context, appWidgetManager, appWidgetId, true);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            TalkWidgetStore.clearWidgetState(context, id);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TalkWordbookCompactWidgetProvider.class));
        for (int id : ids) {
            TalkWordbookWidgetProvider.updateSingleWidget(context, mgr, id, true);
        }
    }
}
`;

const TALK_WORDBOOK_WIDGET_SERVICE_JAVA = `package app.wundermiku.talk;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class TalkWordbookWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        boolean compact = intent.getBooleanExtra("talk_wb_compact", false);
        int listHeightDp = intent.getIntExtra("talk_wb_item_height_dp", 164);
        return new WordbookRemoteViewsFactory(this.getApplicationContext(), widgetId, compact, listHeightDp);
    }

    private static final class WordbookRemoteViewsFactory implements RemoteViewsFactory {
        private final Context ctx;
        private final int widgetId;
        private final boolean compact;
        private final int listHeightDp;
        private String bookId = "builtin-featured";
        private String bookName = "精选示例词册";
        private JSONArray items = new JSONArray();
        private TalkWidgetStore.ThemeColors colors;

        WordbookRemoteViewsFactory(Context ctx, int widgetId, boolean compact, int listHeightDp) {
            this.ctx = ctx;
            this.widgetId = widgetId;
            this.compact = compact;
            this.listHeightDp = Math.max(108, listHeightDp);
            this.colors = TalkWidgetStore.getThemeColors(ctx);
        }

        private int repeatCount() {
            if (items == null || items.length() <= 1) return 1;
            return Math.max(1, Math.min(20, 300 / items.length()));
        }

        @Override
        public void onCreate() {
            onDataSetChanged();
        }

        @Override
        public void onDataSetChanged() {
            this.colors = TalkWidgetStore.getThemeColors(ctx);
            String lang = TalkWidgetStore.getLang(ctx);
            boolean isEn = "en".equals(lang) || "pure-en".equals(lang);
            JSONObject book = TalkWidgetStore.getBookForWidget(ctx, widgetId);
            this.bookId = book.optString("id", "builtin-featured");
            this.bookName = book.optString("name", isEn ? "Featured Deck" : "精选示例词册");
            JSONArray next = book.optJSONArray("items");
            this.items = next != null ? next : new JSONArray();
        }

        @Override
        public void onDestroy() {
            this.items = new JSONArray();
        }

        @Override
        public int getCount() {
            return items != null ? items.length() * repeatCount() : 0;
        }

        @Override
        public RemoteViews getViewAt(int position) {
            int layoutId = compact ? R.layout.widget_talk_wordbook_item_compact : R.layout.widget_talk_wordbook_item;
            RemoteViews row = new RemoteViews(ctx.getPackageName(), layoutId);
            int len = items != null ? items.length() : 0;
            if (len <= 0 || position < 0 || position >= len * repeatCount()) return row;

            int realPos = position % len;
            JSONObject item = items.optJSONObject(realPos);
            if (item == null) item = new JSONObject();

            String term = item.optString("term", "");
            String kind = "chunk".equals(item.optString("kind", "")) ? "chunk" : "word";
            String phonetic = item.optString("phonetic", "");
            String pos = item.optString("pos", "");
            String meaning = item.optString("meaning", "");

            row.setTextColor(R.id.widget_wb_item_book, colors.accent);
            row.setTextColor(R.id.widget_wb_item_num, colors.muted);
            row.setTextColor(R.id.widget_wb_item_term, colors.ink);
            row.setTextColor(R.id.widget_wb_item_term_multi, colors.ink);
            row.setTextColor(R.id.widget_wb_item_meta, colors.muted);
            row.setTextColor(R.id.widget_wb_item_meaning, colors.inkSoft);

            row.setTextViewText(R.id.widget_wb_item_book, bookName + " ▾");

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                row.setViewLayoutHeight(R.id.widget_wb_item_root, (float) listHeightDp, TypedValue.COMPLEX_UNIT_DIP);
            }

            if (term.contains(" ")) {
                row.setViewVisibility(R.id.widget_wb_item_term, View.GONE);
                row.setViewVisibility(R.id.widget_wb_item_term_multi, View.VISIBLE);
                row.setTextViewText(R.id.widget_wb_item_term_multi, term);
                float multiSp = compact
                    ? (term.length() <= 14 ? 22f : 18.5f)
                    : (term.length() <= 18 ? 28f : 23f);
                row.setTextViewTextSize(R.id.widget_wb_item_term_multi, TypedValue.COMPLEX_UNIT_SP, multiSp);
            } else {
                row.setViewVisibility(R.id.widget_wb_item_term_multi, View.GONE);
                row.setViewVisibility(R.id.widget_wb_item_term, View.VISIBLE);
                row.setTextViewText(R.id.widget_wb_item_term, term);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                    float termSp = compact
                        ? (term.length() <= 9 ? 31f : (term.length() <= 14 ? 24f : 18f))
                        : (term.length() <= 11 ? 39f : (term.length() <= 17 ? 31f : 24f));
                    row.setTextViewTextSize(R.id.widget_wb_item_term, TypedValue.COMPLEX_UNIT_SP, termSp);
                }
            }

            String numText = compact
                ? (len < 100
                    ? String.format(Locale.US, "%02d/%02d", realPos + 1, len)
                    : String.format(Locale.US, "%d/%d", realPos + 1, len))
                : String.format(Locale.US, "%02d / %02d", realPos + 1, len);
            row.setTextViewText(R.id.widget_wb_item_num, numText);

            String meta = !phonetic.isEmpty() && !pos.isEmpty()
                ? (phonetic + " · " + pos)
                : (!phonetic.isEmpty() ? phonetic : pos);
            if (!meta.isEmpty()) {
                row.setTextViewText(R.id.widget_wb_item_meta, meta);
                row.setViewVisibility(R.id.widget_wb_item_meta, View.VISIBLE);
            } else {
                row.setViewVisibility(R.id.widget_wb_item_meta, View.GONE);
            }

            if (!meaning.isEmpty()) {
                row.setTextViewText(R.id.widget_wb_item_meaning, meaning);
                row.setViewVisibility(R.id.widget_wb_item_meaning, View.VISIBLE);
            } else {
                row.setViewVisibility(R.id.widget_wb_item_meaning, View.GONE);
            }

            Intent pickFill = new Intent();
            pickFill.putExtra("talk_wb_click", "pick_book");
            pickFill.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            row.setOnClickFillInIntent(R.id.widget_wb_item_book_btn, pickFill);

            String openBookUrl = TalkWidgetStore.buildOpenUrl(ctx, "wordbook", "", "", bookId);
            Intent bookFill = new Intent();
            bookFill.putExtra("talk_wb_click", "open_book");
            bookFill.setData(Uri.parse(openBookUrl));
            bookFill.putExtra("talk_deeplink_url", openBookUrl);
            row.setOnClickFillInIntent(R.id.widget_wb_item_num, bookFill);

            String openUrl = TalkWidgetStore.buildOpenUrl(ctx, kind, term, "", "");
            Intent wordFill = new Intent();
            wordFill.putExtra("talk_wb_click", "open_word");
            wordFill.setData(Uri.parse(openUrl));
            wordFill.putExtra("talk_deeplink_url", openUrl);
            row.setOnClickFillInIntent(R.id.widget_wb_item_body, wordFill);
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return new RemoteViews(ctx.getPackageName(), R.layout.widget_talk_wordbook_loading);
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
`;

const TALK_WORDBOOK_CONFIG_ACTIVITY_JAVA = `package app.wundermiku.talk;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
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

    private boolean isCompactWidget(AppWidgetManager mgr, int widgetId) {
        try {
            AppWidgetProviderInfo info = mgr.getAppWidgetInfo(widgetId);
            if (info != null && info.provider != null) {
                return TalkWordbookCompactWidgetProvider.class.getName().equals(info.provider.getClassName());
            }
        } catch (Exception ignored) { }
        return false;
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
        cardBg.setCornerRadius(dp(24));
        cardBg.setStroke(dp(1), c.border);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(cardBg);
        root.setPadding(dp(20), dp(18), dp(20), dp(16));

        TextView kicker = new TextView(this);
        kicker.setText(isEn ? "WORDBOOK WIDGET" : "词册小组件");
        kicker.setTextColor(c.accent);
        kicker.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        kicker.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(kicker);

        TextView title = new TextView(this);
        title.setText(isEn ? "Choose a deck to bind" : "选择要绑定的词册");
        title.setTextColor(c.ink);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f);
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
                boolean compact = isCompactWidget(mgr, appWidgetId);
                TalkWordbookWidgetProvider.updateSingleWidget(this, mgr, appWidgetId, compact);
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

        JSONObject w = TalkWidgetStore.getTodayWord(ctx);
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

const TALK_WORDBOOK_ROUTER_ACTIVITY_JAVA = `package app.wundermiku.talk;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public class TalkWordbookRouterActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent src = getIntent();
        String action = src != null ? src.getStringExtra("talk_wb_click") : "";
        if ("pick_book".equals(action)) {
            int widgetId = src.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                Intent cfg = new Intent(this, TalkWordbookConfigActivity.class);
                cfg.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
                cfg.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(cfg);
            }
        } else {
            String url = src != null ? src.getStringExtra("talk_deeplink_url") : "";
            if ((url == null || url.isEmpty()) && src != null && src.getData() != null) {
                url = src.getData().toString();
            }
            Intent open = new Intent(this, MainActivity.class);
            open.setAction(Intent.ACTION_VIEW);
            if (url != null && !url.isEmpty()) {
                open.setData(Uri.parse(url));
                open.putExtra("talk_deeplink_url", url);
            }
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
        }
        finish();
        overridePendingTransition(0, 0);
    }
}
`;

async function writeWidgetJavaSources(javaPkgDir) {
  await writeTextFile(path.join(javaPkgDir, "TalkWidgetStore.java"), TALK_WIDGET_STORE_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkDailyWidgetProvider.java"), TALK_DAILY_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkDailyCompactWidgetProvider.java"), TALK_DAILY_COMPACT_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookWidgetProvider.java"), TALK_WORDBOOK_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookCompactWidgetProvider.java"), TALK_WORDBOOK_COMPACT_WIDGET_PROVIDER_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookWidgetService.java"), TALK_WORDBOOK_WIDGET_SERVICE_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookConfigActivity.java"), TALK_WORDBOOK_CONFIG_ACTIVITY_JAVA);
  await writeTextFile(path.join(javaPkgDir, "TalkWordbookRouterActivity.java"), TALK_WORDBOOK_ROUTER_ACTIVITY_JAVA);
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
  await writeDailyLayouts(resDir);
  await writeWordbookLayouts(resDir);
  const javaPkgDir = path.join(androidDir, "app/src/main/java/app/wundermiku/talk");
  await writeWidgetJavaSources(javaPkgDir);
}
