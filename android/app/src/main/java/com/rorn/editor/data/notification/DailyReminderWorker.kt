package com.rorn.editor.data.notification

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.rorn.editor.R
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.domain.model.DailyNotificationDecision
import com.rorn.editor.domain.usecase.DailyReminderScheduleCalculator
import com.rorn.editor.presentation.MainActivity
import com.rorn.editor.presentation.i18n.RornLocaleController
import java.time.ZoneId

/**
 * WorkManager worker delivering at most 1 notification every 24h strictly inside the user's
 * 3:00 PM - 4:00 PM local time window, then chaining tomorrow's window cleanly.
 */
class DailyReminderWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val prefs = RornCommercialPreferencesStore(applicationContext)
        val localizedContext = RornLocaleController.createLocalizedContext(
            base = applicationContext,
            language = prefs.selectedLanguage.value,
        )
        val nowMs = System.currentTimeMillis()
        val zoneId = ZoneId.systemDefault()

        val decision = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = nowMs,
            zoneId = zoneId,
            remindersEnabled = prefs.isDailyReminderEnabled(),
            hasPermission = hasNotificationPermission(applicationContext),
            lastNotifiedEpochDay = prefs.getLastNotifiedEpochDay(),
            lastNotifiedAtMs = prefs.getLastNotifiedAtMs(),
        )

        if (decision is DailyNotificationDecision.PostNow) {
            ensureNotificationChannel(localizedContext)
            postDailyStudioNotification(localizedContext)
            prefs.recordDailyNotificationSent(
                epochDay = decision.epochDay,
                sentAtMs = decision.sentAtMs,
            )
        }

        // Chain the next local 3:00-4:00 PM run if reminders remain active.
        if (prefs.isDailyReminderEnabled()) {
            DailyReminderScheduler.scheduleNext(
                context = applicationContext,
                replaceExisting = true,
            )
        }

        return Result.success()
    }

    private fun postDailyStudioNotification(localizedContext: Context) {
        if (!hasNotificationPermission(localizedContext)) return

        val launchIntent = Intent(localizedContext, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_LAUNCH_SOURCE, SOURCE_DAILY_REMINDER)
        }
        val pendingIntent = PendingIntent.getActivity(
            localizedContext,
            NOTIFICATION_REQUEST_CODE,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(localizedContext, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_rorn_notification)
            .setContentTitle(localizedContext.getString(R.string.notification_daily_title))
            .setContentText(localizedContext.getString(R.string.notification_daily_body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(localizedContext).notify(DAILY_NOTIFICATION_ID, notification)
        }
    }

    companion object {
        const val CHANNEL_ID = "rorn_daily_studio_reminder"
        const val EXTRA_LAUNCH_SOURCE = "rorn_extra_launch_source"
        const val SOURCE_DAILY_REMINDER = "daily_reminder_3_4_pm"
        private const val DAILY_NOTIFICATION_ID = 4301
        private const val NOTIFICATION_REQUEST_CODE = 4302

        fun hasNotificationPermission(context: Context): Boolean {
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
                return false
            }
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            }
        }

        fun ensureNotificationChannel(context: Context) {
            val prefs = RornCommercialPreferencesStore(context)
            val localized = RornLocaleController.createLocalizedContext(context, prefs.selectedLanguage.value)
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                localized.getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = localized.getString(R.string.notification_channel_desc)
                enableLights(true)
                lightColor = android.graphics.Color.CYAN
            }
            manager.createNotificationChannel(channel)
        }
    }
}
