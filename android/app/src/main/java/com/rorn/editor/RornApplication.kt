package com.rorn.editor

import android.app.Application
import com.rorn.editor.data.notification.DailyReminderScheduler

/**
 * RORN Studio commercial application entry point.
 * Ensures notification channel and daily 3:00-4:00 PM local schedule stay synced
 * without running any blocking work or idle background loops on startup.
 */
class RornApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        DailyReminderScheduler.syncFromPreferences(
            context = this,
            replaceExisting = false,
        )
    }
}
