# Keep kotlinx.serialization serializers and data models
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class app.wundermiku.talk.nativeapp.data.model.**$$serializer { *; }
-keepclassmembers class app.wundermiku.talk.nativeapp.data.model.** {
    *** Companion;
}
-keepclasseswithmembers class app.wundermiku.talk.nativeapp.data.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Room generated implementations
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-dontwarn androidx.room.paging.**

# OkHttp optional TLS platforms
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Glance AppWidget receivers
-keep class app.wundermiku.talk.nativeapp.platform.TalkDailyWidgetReceiver { *; }
