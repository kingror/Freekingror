package com.rorn.editor.domain.model

enum class ExportProfileId {
    FAST_DRAFT,
    BALANCED_1080P,
    HIGH_QUALITY,
}

/**
 * Offline export encoding preset mapped directly to AndroidX Media3 Transformer settings.
 */
data class ExportPresetProfile(
    val id: ExportProfileId,
    val title: String,
    val subtitle: String,
    val targetHeightPx: Int,
    val targetFps: Int,
    val videoBitrateBps: Int,
    val audioBitrateBps: Int,
    val preferHevc: Boolean,
)

object ExportPresetCatalog {
    val PROFILES: List<ExportPresetProfile> = listOf(
        ExportPresetProfile(
            id = ExportProfileId.FAST_DRAFT,
            title = "Fast Draft",
            subtitle = "720p · 30fps · 4.5 Mbps H.264",
            targetHeightPx = 720,
            targetFps = 30,
            videoBitrateBps = 4_500_000,
            audioBitrateBps = 128_000,
            preferHevc = false,
        ),
        ExportPresetProfile(
            id = ExportProfileId.BALANCED_1080P,
            title = "Balanced 1080p",
            subtitle = "1080p · 30fps · 12 Mbps H.264",
            targetHeightPx = 1080,
            targetFps = 30,
            videoBitrateBps = 12_000_000,
            audioBitrateBps = 192_000,
            preferHevc = false,
        ),
        ExportPresetProfile(
            id = ExportProfileId.HIGH_QUALITY,
            title = "High Quality",
            subtitle = "2160p · 60fps · 28 Mbps HEVC",
            targetHeightPx = 2160,
            targetFps = 60,
            videoBitrateBps = 28_000_000,
            audioBitrateBps = 320_000,
            preferHevc = true,
        ),
    )

    fun findById(id: ExportProfileId): ExportPresetProfile =
        PROFILES.firstOrNull { it.id == id } ?: PROFILES[1]
}

sealed interface ExportJobState {
    data object Idle : ExportJobState
    data class Exporting(val profile: ExportPresetProfile, val progressPercent: Int) : ExportJobState
    data class InsufficientStorage(
        val profile: ExportPresetProfile,
        val requiredBytes: Long,
        val availableBytes: Long,
    ) : ExportJobState
    data class Completed(val outputPath: String, val profile: ExportPresetProfile, val durationMs: Long) : ExportJobState
    data class Failed(val message: String) : ExportJobState
}
