package com.rorn.editor.data.notification

import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.domain.usecase.DailyReminderScheduleCalculator
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/**
 * Schedules and maintains RORN's single daily 3:00-4:00 PM local WorkManager job.
 * Uses chained OneTimeWorkRequest aligned to local ZonedDateTime so timezone changes
 * and DST shifts never drift outside the [15:00, 16:00) window.
 */
object DailyReminderScheduler {
    const val UNIQUE_WORK_NAME = "rorn_daily_studio_reminder_work"

    fun syncFromPreferences(
        context: Context,
        replaceExisting: Boolean = false,
    ) {
        val prefs = RornCommercialPreferencesStore(context)
        if (!prefs.isDailyReminderEnabled()) {
            cancelAll(context)
            return
        }
        DailyReminderWorker.ensureNotificationChannel(context)
        scheduleNext(context, replaceExisting = replaceExisting)
    }

    fun scheduleNext(
        context: Context,
        replaceExisting: Boolean,
        nowMs: Long = System.currentTimeMillis(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ) {
        val prefs = RornCommercialPreferencesStore(context)
        val plan = DailyReminderScheduleCalculator.computeNextSchedulePlan(
            nowMs = nowMs,
            zoneId = zoneId,
            lastNotifiedEpochDay = prefs.getLastNotifiedEpochDay(),
            lastNotifiedAtMs = prefs.getLastNotifiedAtMs(),
            preferredMinuteInHour = prefs.getOrCreateScheduleMinuteOffset(),
        )

        val workRequest = OneTimeWorkRequestBuilder<DailyReminderWorker>()
            .setInitialDelay(plan.delayMs, TimeUnit.MILLISECONDS)
            .addTag(UNIQUE_WORK_NAME)
            .build()

        val policy = if (replaceExisting) {
            ExistingWorkPolicy.REPLACE
        } else {
            ExistingWorkPolicy.KEEP
        }

        WorkManager.getInstance(context.applicationContext)
            .enqueueUniqueWork(UNIQUE_WORK_NAME, policy, workRequest)
    }

    fun cancelAll(context: Context) {
        WorkManager.getInstance(context.applicationContext)
            .cancelUniqueWork(UNIQUE_WORK_NAME)
    }
}
