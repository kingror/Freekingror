package com.rorn.editor.domain.usecase

import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.model.UpdateEvaluationResult
import com.rorn.editor.domain.model.UpdateGraceTrackingState

/**
 * Pure domain state machine enforcing RORN's 7-day update grace policy:
 * - Never blocks normal app startup when up to date or within the 7-day grace window.
 * - Starts tracking [firstSeenAvailableAtMs] the first time a newer version is observed.
 * - Uses monotonic wall-clock tracking ([maxObservedWallClockMs]) so backward clock or
 *   timezone changes cannot reset or extend the 7-day countdown.
 * - Enforces offline launches accurately once an update cycle has started.
 * - Blocks navigation to the main editor screen once 7 full days (604,800,000 ms) have elapsed.
 */
object AppUpdateGracePolicy {
    const val GRACE_PERIOD_DAYS: Long = 7L
    const val MILLIS_PER_HOUR: Long = 3_600_000L
    const val MILLIS_PER_DAY: Long = 24L * MILLIS_PER_HOUR
    const val GRACE_PERIOD_MS: Long = GRACE_PERIOD_DAYS * MILLIS_PER_DAY

    fun evaluate(
        installedVersionCode: Int,
        availableVersionCode: Int?,
        persistedTracking: UpdateGraceTrackingState,
        nowMs: Long,
        downloadedReadyToInstall: Boolean = persistedTracking.isFlexibleUpdateDownloaded,
    ): UpdateEvaluationResult {
        val safeNowMs = maxOf(
            nowMs.coerceAtLeast(0L),
            persistedTracking.maxObservedWallClockMs ?: 0L,
        )

        // Installed version caught up (or newer): reset update tracking cleanly.
        if (availableVersionCode != null && availableVersionCode <= installedVersionCode) {
            return UpdateEvaluationResult(
                status = AppUpdateStatus.UpToDate(
                    installedVersionCode = installedVersionCode,
                    lastCheckedAtMs = safeNowMs,
                ),
                nextTrackingState = UpdateGraceTrackingState(
                    trackedAvailableVersionCode = null,
                    firstSeenAvailableAtMs = null,
                    maxObservedWallClockMs = safeNowMs,
                    lastCheckedAtMs = safeNowMs,
                    isFlexibleUpdateDownloaded = false,
                    bannerDismissedForSession = false,
                ),
            )
        }

        val effectiveAvailableVersion: Int? = when {
            availableVersionCode != null && availableVersionCode > installedVersionCode -> availableVersionCode
            persistedTracking.trackedAvailableVersionCode != null &&
                persistedTracking.trackedAvailableVersionCode > installedVersionCode ->
                persistedTracking.trackedAvailableVersionCode
            else -> null
        }

        if (effectiveAvailableVersion == null) {
            return UpdateEvaluationResult(
                status = AppUpdateStatus.UpToDate(
                    installedVersionCode = installedVersionCode,
                    lastCheckedAtMs = if (availableVersionCode != null) safeNowMs else persistedTracking.lastCheckedAtMs,
                ),
                nextTrackingState = UpdateGraceTrackingState(
                    trackedAvailableVersionCode = null,
                    firstSeenAvailableAtMs = null,
                    maxObservedWallClockMs = safeNowMs,
                    lastCheckedAtMs = if (availableVersionCode != null) safeNowMs else persistedTracking.lastCheckedAtMs,
                    isFlexibleUpdateDownloaded = false,
                    bannerDismissedForSession = false,
                ),
            )
        }

        val anchorTimestampMs = persistedTracking.firstSeenAvailableAtMs ?: safeNowMs
        val elapsedMs = (safeNowMs - anchorTimestampMs).coerceAtLeast(0L)
        val nextCheckedAt = if (availableVersionCode != null) safeNowMs else persistedTracking.lastCheckedAtMs

        val nextTracking = persistedTracking.copy(
            trackedAvailableVersionCode = effectiveAvailableVersion,
            firstSeenAvailableAtMs = anchorTimestampMs,
            maxObservedWallClockMs = safeNowMs,
            lastCheckedAtMs = nextCheckedAt,
            isFlexibleUpdateDownloaded = downloadedReadyToInstall,
        )

        return if (elapsedMs >= GRACE_PERIOD_MS) {
            UpdateEvaluationResult(
                status = AppUpdateStatus.MandatoryUpdateRequired(
                    installedVersionCode = installedVersionCode,
                    availableVersionCode = effectiveAvailableVersion,
                    firstSeenAtMs = anchorTimestampMs,
                    overdueMs = elapsedMs - GRACE_PERIOD_MS,
                    downloadedReadyToInstall = downloadedReadyToInstall,
                ),
                nextTrackingState = nextTracking,
            )
        } else {
            val remainingMs = (GRACE_PERIOD_MS - elapsedMs).coerceAtLeast(0L)
            val daysRemaining = (remainingMs / MILLIS_PER_DAY).toInt()
            val hoursRemaining = ((remainingMs % MILLIS_PER_DAY) / MILLIS_PER_HOUR).toInt()
            UpdateEvaluationResult(
                status = AppUpdateStatus.UpdateAvailableInGrace(
                    installedVersionCode = installedVersionCode,
                    availableVersionCode = effectiveAvailableVersion,
                    firstSeenAtMs = anchorTimestampMs,
                    elapsedMs = elapsedMs,
                    remainingMs = remainingMs,
                    daysRemaining = daysRemaining,
                    hoursRemaining = hoursRemaining,
                    downloadedReadyToInstall = downloadedReadyToInstall,
                ),
                nextTrackingState = nextTracking,
            )
        }
    }
}
