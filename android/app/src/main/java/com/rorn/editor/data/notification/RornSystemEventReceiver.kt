package com.rorn.editor.data.notification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Re-aligns RORN's daily 3:00-4:00 PM local reminder schedule on reboot, app upgrade,
 * timezone change, or manual clock adjustment so notifications remain strictly in local 3-4 PM.
 */
class RornSystemEventReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action in HANDLED_ACTIONS) {
            DailyReminderScheduler.syncFromPreferences(
                context = context.applicationContext,
                replaceExisting = true,
            )
        }
    }

    companion object {
        private val HANDLED_ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_TIME_SET,
            Intent.ACTION_MY_PACKAGE_REPLACED,
        )
    }
}
