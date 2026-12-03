package com.rorn.editor.domain.math

import com.rorn.editor.domain.model.ExportPresetProfile
import java.util.Locale

data class ExportStorageCheckResult(
    val estimatedRequiredBytes: Long,
    val availableBytes: Long,
    val isSufficient: Boolean,
    val deficitBytes: Long,
)

/**
 * Pure domain estimator verifying device storage capacity before launching Media3 Transformer
 * exports so low-storage devices fail gracefully with an actionable warning instead of partial files.
 */
object ExportStorageEstimator {

    const val DEFAULT_SAFETY_MARGIN_MULTIPLIER = 1.25f
    const val DEFAULT_CONTAINER_HEADROOM_BYTES = 25L * 1024L * 1024L // 25 MB safety buffer

    fun estimateRequiredBytes(
        timelineDurationMs: Long,
        profile: ExportPresetProfile,
        safetyMarginMultiplier: Float = DEFAULT_SAFETY_MARGIN_MULTIPLIER,
        headroomBytes: Long = DEFAULT_CONTAINER_HEADROOM_BYTES,
    ): Long {
        val safeDurationSec = timelineDurationMs.coerceAtLeast(1_000L) / 1_000.0
        val totalBitsPerSec = profile.videoBitrateBps.toLong().coerceAtLeast(500_000L) +
            profile.audioBitrateBps.toLong().coerceAtLeast(64_000L)
        val estimatedPayloadBytes = (safeDurationSec * (totalBitsPerSec / 8.0)).toLong()
        val paddedBytes = (estimatedPayloadBytes * safetyMarginMultiplier.coerceAtLeast(1.0f)).toLong()
        return (paddedBytes + headroomBytes.coerceAtLeast(0L)).coerceAtLeast(headroomBytes)
    }

    fun evaluate(
        timelineDurationMs: Long,
        profile: ExportPresetProfile,
        availableBytes: Long,
    ): ExportStorageCheckResult {
        val required = estimateRequiredBytes(timelineDurationMs, profile)
        val safeAvailable = availableBytes.coerceAtLeast(0L)
        val sufficient = safeAvailable >= required
        val deficit = if (sufficient) 0L else (required - safeAvailable)
        return ExportStorageCheckResult(
            estimatedRequiredBytes = required,
            availableBytes = safeAvailable,
            isSufficient = sufficient,
            deficitBytes = deficit,
        )
    }

    fun formatSizeReadable(bytes: Long): String {
        val safeBytes = bytes.coerceAtLeast(0L)
        val mb = safeBytes / (1024.0 * 1024.0)
        return if (mb >= 1024.0) {
            String.format(Locale.US, "%.2f GB", mb / 1024.0)
        } else {
            String.format(Locale.US, "%.0f MB", mb.coerceAtLeast(1.0))
        }
    }
}
