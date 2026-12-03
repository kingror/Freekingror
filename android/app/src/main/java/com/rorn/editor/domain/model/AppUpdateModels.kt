package com.rorn.editor.domain.model

/**
 * Persisted state for RORN's 7-day update grace window, including monotonic
 * wall-clock floor tracking to defend against clock-rollback tampering.
 */
data class UpdateGraceTrackingState(
    val trackedAvailableVersionCode: Int? = null,
    val firstSeenAvailableAtMs: Long? = null,
    val maxObservedWallClockMs: Long? = null,
    val lastCheckedAtMs: Long? = null,
    val isFlexibleUpdateDownloaded: Boolean = false,
    val bannerDismissedForSession: Boolean = false,
)

sealed interface AppUpdateStatus {
    val installedVersionCode: Int

    data class Checking(
        override val installedVersionCode: Int,
    ) : AppUpdateStatus

    data class UpToDate(
        override val installedVersionCode: Int,
        val lastCheckedAtMs: Long?,
    ) : AppUpdateStatus

    data class UpdateAvailableInGrace(
        override val installedVersionCode: Int,
        val availableVersionCode: Int,
        val firstSeenAtMs: Long,
        val elapsedMs: Long,
        val remainingMs: Long,
        val daysRemaining: Int,
        val hoursRemaining: Int,
        val downloadedReadyToInstall: Boolean = false,
    ) : AppUpdateStatus

    data class MandatoryUpdateRequired(
        override val installedVersionCode: Int,
        val availableVersionCode: Int,
        val firstSeenAtMs: Long,
        val overdueMs: Long,
        val downloadedReadyToInstall: Boolean = false,
    ) : AppUpdateStatus
}

data class UpdateEvaluationResult(
    val status: AppUpdateStatus,
    val nextTrackingState: UpdateGraceTrackingState,
)
