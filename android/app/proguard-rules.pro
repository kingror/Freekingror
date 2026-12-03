# RORN Commercial Release R8 / ProGuard Rules

# Keep Room entities & DAOs referenced reflectively by generated code
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-dontwarn androidx.room.paging.**

# Media3 GL effects & Transformer custom effect pipelines
-keep class com.rorn.editor.data.export.** { *; }
-keep class com.rorn.editor.engine.gl.** { *; }

# Google Play In-App Updates
-keep class com.google.android.play.core.appupdate.** { *; }

# WorkManager workers instantiated via reflection
-keepclassmembers class com.rorn.editor.data.notification.DailyReminderWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Remove verbose debug logging in commercial release builds
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
}
