package com.rorn.editor.domain.model

/**
 * Pure normalized clip spatial transform stored in Room DB and shared 1:1
 * between the live OpenGL ES preview renderer and Media3 Transformer export.
 *
 * Coordinate convention:
 * - [x], [y]: offset from canvas center in normalized viewport units where
 *   +1.0f = full canvas width / height right / down, 0.0f = exact center.
 * - [scaleX], [scaleY]: scale factors relative to "fit-inside-viewport" baseline (1.0f).
 *   When [aspectLocked] is true, [scaleX] and [scaleY] scale proportionally.
 * - [rotationDeg]: clockwise rotation in degrees.
 * - [opacity]: alpha multiplier [0.0f .. 1.0f].
 */
data class NormalizedTransform(
    val x: Float = 0f,
    val y: Float = 0f,
    val scaleX: Float = 1f,
    val scaleY: Float = 1f,
    val rotationDeg: Float = 0f,
    val opacity: Float = 1f,
    val aspectLocked: Boolean = true,
) {
    /** Average scale helper for compact HUD readouts. */
    val uniformScale: Float get() = (scaleX + scaleY) * 0.5f

    companion object {
        fun centered(
            opacity: Float = 1f,
            aspectLocked: Boolean = true,
        ): NormalizedTransform = NormalizedTransform(
            x = 0f,
            y = 0f,
            scaleX = 1f,
            scaleY = 1f,
            rotationDeg = 0f,
            opacity = opacity,
            aspectLocked = aspectLocked,
        )
    }
}

/**
 * Viewport rectangle of the active aspect-ratio preview frame inside GLSurfaceView / Compose Canvas.
 */
data class PreviewViewportFrame(
    val leftPx: Float,
    val topPx: Float,
    val widthPx: Float,
    val heightPx: Float,
) {
    val rightPx: Float get() = leftPx + widthPx
    val bottomPx: Float get() = topPx + heightPx
    val centerXPx: Float get() = leftPx + widthPx * 0.5f
    val centerYPx: Float get() = topPx + heightPx * 0.5f
}

enum class CornerHandle {
    TOP_LEFT,
    TOP_RIGHT,
    BOTTOM_LEFT,
    BOTTOM_RIGHT,
}

/**
 * Center + frame-edge magnetic snapping indicators rendered in #00FFFF Neon Cyan.
 */
data class SnapGuideState(
    val centerX: Boolean = false,
    val centerY: Boolean = false,
    val leftEdge: Boolean = false,
    val rightEdge: Boolean = false,
    val topEdge: Boolean = false,
    val bottomEdge: Boolean = false,
) {
    val hasAnyGuide: Boolean
        get() = centerX || centerY || leftEdge || rightEdge || topEdge || bottomEdge

    companion object {
        val NONE = SnapGuideState()
    }
}

enum class PreviewResolutionTier(val scaleMultiplier: Float, val maxLongEdgePx: Int) {
    /** Ultra-fast draft proxy scrub/play tier for zero-hitch pacing on 4K or low-RAM devices. */
    PROXY_DRAFT(scaleMultiplier = 0.50f, maxLongEdgePx = 640),
    /** Fast scrub / drag / pinch tier for smooth 60fps feedback on mid/low-end GPUs. */
    INTERACTIVE(scaleMultiplier = 0.65f, maxLongEdgePx = 854),
    /** Real-time multi-track playback tier balancing sharpness and thermal budget. */
    PLAYBACK(scaleMultiplier = 0.85f, maxLongEdgePx = 1080),
    /** Paused / settled full-clarity inspection tier. */
    FULL_HD(scaleMultiplier = 1.0f, maxLongEdgePx = 1280),
}

enum class ProxyMode(val label: String) {
    OFF("ORIG"),
    AUTO_DRAFT("PROXY AUTO"),
    FORCE_PROXY("PROXY ON"),
}

/**
 * Ephemeral non-destructive Before (Raw) vs After (Grade + Transform + Transition) A/B comparison state.
 */
data class SplitWipeState(
    val enabled: Boolean = false,
    val positionFraction: Float = 0.5f,
)

data class PreviewLayerSpec(
    val clipId: String,
    val trackId: String,
    val zIndex: Int,
    val mediaUri: String,
    val isOverlay: Boolean,
    val startMs: Long,
    val durationMs: Long,
    val sourceOffsetMs: Long,
    val mediaAspectRatio: Float,
    val transform: NormalizedTransform,
    val proxyUri: String? = null,
    val isFreezeFrame: Boolean = false,
    val snapshotUri: String? = null,
    val transition: ClipTransitionSpec = ClipTransitionSpec.NONE,
    val textOverlay: TextOverlayStyle? = null,
) {
    val endMs: Long get() = startMs + durationMs
    val isTextLayer: Boolean get() = textOverlay != null

    fun resolvePlaybackUri(proxyMode: ProxyMode): String {
        if (isFreezeFrame && !snapshotUri.isNullOrBlank()) return snapshotUri
        return when (proxyMode) {
            ProxyMode.OFF -> mediaUri
            ProxyMode.AUTO_DRAFT, ProxyMode.FORCE_PROXY -> proxyUri?.takeIf { it.isNotBlank() } ?: mediaUri
        }
    }
}

/**
 * Captured still reference snapshot or freeze-frame asset persisted in Room DB.
 */
data class FrameSnapshot(
    val id: String,
    val projectId: String,
    val timestampMs: Long,
    val imageUri: String,
    val label: String,
    val aspectRatio: Float = 16f / 9f,
    val createdAtMs: Long = System.currentTimeMillis(),
)

data class SnapMutationResult(
    val transform: NormalizedTransform,
    val guides: SnapGuideState,
)

/**
 * Timestamped beat or edit marker dropped onto the offline timeline on tap.
 */
data class TimelineMarker(
    val id: String,
    val projectId: String,
    val timestampMs: Long,
    val label: String = "BEAT",
    val colorHex: Long = 0xFF00FFFF,
)

/**
 * In-Out loop region for repeated playback of specific edits, transitions, or color grades.
 */
data class LoopRegion(
    val inMs: Long = 0L,
    val outMs: Long = 0L,
    val enabled: Boolean = false,
) {
    val isValid: Boolean get() = outMs > inMs + MIN_LOOP_SPAN_MS

    companion object {
        const val MIN_LOOP_SPAN_MS = 250L
    }
}

data class ProjectEditorMetadata(
    val projectId: String,
    val selectedPresetId: String = "none",
    val presetIntensity: Float = 1f,
    val rippleModeEnabled: Boolean = true,
    val loopRegion: LoopRegion = LoopRegion(),
    val proxyMode: ProxyMode = ProxyMode.AUTO_DRAFT,
    val lastSavedRevision: Long = 0L,
    val lastSavedAtMs: Long = 0L,
)
