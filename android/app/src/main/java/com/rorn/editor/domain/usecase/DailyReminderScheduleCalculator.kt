package com.rorn.editor.domain.usecase

import com.rorn.editor.domain.model.DailyNotificationDecision
import com.rorn.editor.domain.model.DailySchedulePlan
import com.rorn.editor.domain.model.NotificationSkipReason
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Timezone-safe pure calculator enforcing RORN's daily notification rules:
 * - Strictly 1 notification per calendar day / 24h cycle.
 * - Strictly inside the 3:00 PM - 4:00 PM local time window ([15:00, 16:00)).
 * - Adapts cleanly across DST transitions and local timezone travel.
 */
object DailyReminderScheduleCalculator {
    const val WINDOW_START_HOUR = 15 // 3:00 PM local
    const val WINDOW_END_HOUR = 16   // 4:00 PM local (exclusive)
    const val MIN_COOLDOWN_MS = 20L * 60L * 60L * 1000L // 20h floor across timezone travel

    fun evaluateDelivery(
        nowMs: Long,
        zoneId: ZoneId,
        remindersEnabled: Boolean,
        hasPermission: Boolean,
        lastNotifiedEpochDay: Long?,
        lastNotifiedAtMs: Long?,
    ): DailyNotificationDecision {
        if (!remindersEnabled) {
            return DailyNotificationDecision.Skip(NotificationSkipReason.DISABLED_BY_USER)
        }
        if (!hasPermission) {
            return DailyNotificationDecision.Skip(NotificationSkipReason.MISSING_PERMISSION)
        }

        val nowLocal: ZonedDateTime = Instant.ofEpochMilli(nowMs).atZone(zoneId)
        val todayEpochDay = nowLocal.toLocalDate().toEpochDay()

        if (nowLocal.hour != WINDOW_START_HOUR) {
            return DailyNotificationDecision.Skip(NotificationSkipReason.OUTSIDE_LOCAL_WINDOW)
        }
        if (lastNotifiedEpochDay != null && todayEpochDay <= lastNotifiedEpochDay) {
            return DailyNotificationDecision.Skip(NotificationSkipReason.ALREADY_NOTIFIED_TODAY)
        }
        if (lastNotifiedAtMs != null && (nowMs - lastNotifiedAtMs) < MIN_COOLDOWN_MS) {
            return DailyNotificationDecision.Skip(NotificationSkipReason.WITHIN_24H_COOLDOWN)
        }

        return DailyNotificationDecision.PostNow(
            epochDay = todayEpochDay,
            sentAtMs = nowMs,
        )
    }

    fun computeNextSchedulePlan(
        nowMs: Long,
        zoneId: ZoneId,
        lastNotifiedEpochDay: Long?,
        lastNotifiedAtMs: Long?,
        preferredMinuteInHour: Int = 10,
    ): DailySchedulePlan {
        val clampedMinute = preferredMinuteInHour.coerceIn(0, 45)
        val nowLocal: ZonedDateTime = Instant.ofEpochMilli(nowMs).atZone(zoneId)
        val today = nowLocal.toLocalDate()
        val todayEpochDay = today.toEpochDay()

        val alreadySentToday = lastNotifiedEpochDay != null && todayEpochDay <= lastNotifiedEpochDay
        val inCooldown = lastNotifiedAtMs != null && (nowMs - lastNotifiedAtMs) < MIN_COOLDOWN_MS

        var targetDate = today
        var targetZdt = targetDate.atTime(WINDOW_START_HOUR, clampedMinute).atZone(zoneId)

        if (alreadySentToday || inCooldown || nowLocal.hour >= WINDOW_END_HOUR) {
            targetDate = today.plusDays(1)
            targetZdt = targetDate.atTime(WINDOW_START_HOUR, clampedMinute).atZone(zoneId)
        } else if (nowLocal.hour == WINDOW_START_HOUR) {
            // Inside [15:00, 16:00) and eligible today: fire promptly before 15:56, else next day.
            if (nowLocal.minute >= 55) {
                targetDate = today.plusDays(1)
                targetZdt = targetDate.atTime(WINDOW_START_HOUR, clampedMinute).atZone(zoneId)
            } else if (!nowLocal.isBefore(targetZdt)) {
                val quickTarget = nowLocal.plusSeconds(30)
                targetZdt = if (quickTarget.hour == WINDOW_START_HOUR) {
                    quickTarget
                } else {
                    today.plusDays(1).atTime(WINDOW_START_HOUR, clampedMinute).atZone(zoneId)
                }
            }
        }

        val targetEpochMs = targetZdt.toInstant().toEpochMilli()
        val delayMs = (targetEpochMs - nowMs).coerceAtLeast(1_000L)

        return DailySchedulePlan(
            targetEpochMs = targetEpochMs,
            delayMs = delayMs,
            targetEpochDay = targetZdt.toLocalDate().toEpochDay(),
            localHour = targetZdt.hour,
            localMinute = targetZdt.minute,
        )
    }
}
