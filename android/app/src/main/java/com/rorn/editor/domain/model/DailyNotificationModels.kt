package com.rorn.editor.domain.model

enum class NotificationSkipReason {
    DISABLED_BY_USER,
    MISSING_PERMISSION,
    OUTSIDE_LOCAL_WINDOW,
    ALREADY_NOTIFIED_TODAY,
    WITHIN_24H_COOLDOWN,
}

sealed interface DailyNotificationDecision {
    data class PostNow(
        val epochDay: Long,
        val sentAtMs: Long,
    ) : DailyNotificationDecision

    data class Skip(
        val reason: NotificationSkipReason,
    ) : DailyNotificationDecision
}

data class DailySchedulePlan(
    val targetEpochMs: Long,
    val delayMs: Long,
    val targetEpochDay: Long,
    val localHour: Int,
    val localMinute: Int,
)
