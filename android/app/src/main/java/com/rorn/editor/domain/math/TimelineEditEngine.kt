package com.rorn.editor.domain.math

import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.TextOverlayStyle
import com.rorn.editor.domain.model.TimelineMarker
import java.util.UUID
import kotlin.math.abs

/**
 * Pure offline timeline editing operations supporting:
 * - Split at playhead
 * - Smart Trim & Ripple Delete (auto-close gaps vs leave gaps)
 * - Clip reordering
 * - Beat / Marker drop and magnetic marker navigation
 */
object TimelineEditEngine {

    const val MIN_CLIP_DURATION_MS = 250L
    private const val MARKER_SNAP_THRESHOLD_MS = 180L

    /**
     * Splits [clipId] into left & right segments at [playheadMs] while preserving
     * source media offsets, spatial transforms, and track z-order.
     */
    fun splitClipAtPlayhead(
        clips: List<PreviewLayerSpec>,
        clipId: String,
        playheadMs: Long,
    ): List<PreviewLayerSpec> {
        val target = clips.firstOrNull { it.clipId == clipId } ?: return clips
        val localSplitMs = playheadMs - target.startMs
        if (localSplitMs < MIN_CLIP_DURATION_MS ||
            target.durationMs - localSplitMs < MIN_CLIP_DURATION_MS
        ) {
            return clips
        }

        val leftClip = target.copy(durationMs = localSplitMs)
        val rightClip = target.copy(
            clipId = "${target.clipId}_s_${UUID.randomUUID().toString().take(6)}",
            startMs = target.startMs + localSplitMs,
            durationMs = target.durationMs - localSplitMs,
            sourceOffsetMs = target.sourceOffsetMs + localSplitMs,
        )

        val result = ArrayList<PreviewLayerSpec>(clips.size + 1)
        for (clip in clips) {
            if (clip.clipId == clipId) {
                result += leftClip
                result += rightClip
            } else {
                result += clip
            }
        }
        return result
    }

    /**
     * Deletes [clipId]. When [rippleEnabled] is true, subsequent clips on the same track
     * shift backward automatically to close the gap; otherwise the gap remains intact.
     */
    fun deleteClip(
        clips: List<PreviewLayerSpec>,
        clipId: String,
        rippleEnabled: Boolean,
    ): List<PreviewLayerSpec> {
        val target = clips.firstOrNull { it.clipId == clipId } ?: return clips
        val remaining = clips.filterNot { it.clipId == clipId }
        if (!rippleEnabled) return remaining

        val shiftMs = target.durationMs
        return remaining.map { clip ->
            if (clip.trackId == target.trackId && clip.startMs > target.startMs) {
                clip.copy(startMs = (clip.startMs - shiftMs).coerceAtLeast(0L))
            } else {
                clip
            }
        }
    }

    /**
     * Trims the start edge of [clipId] by [deltaMs].
     * When [rippleEnabled] is true, the clip itself and all following clips on the same track
     * shift to keep the timeline tightly packed without leaving a gap at the head.
     */
    fun trimClipStart(
        clips: List<PreviewLayerSpec>,
        clipId: String,
        deltaMs: Long,
        rippleEnabled: Boolean,
    ): List<PreviewLayerSpec> {
        val target = clips.firstOrNull { it.clipId == clipId } ?: return clips
        val prevClipEndMs = if (rippleEnabled) {
            0L
        } else {
            clips.filter { it.trackId == target.trackId && it.endMs <= target.startMs }
                .maxOfOrNull { it.endMs } ?: 0L
        }
        val maxExtendLeftMs = minOf(target.sourceOffsetMs, target.startMs - prevClipEndMs).coerceAtLeast(0L)
        val maxTrimForward = target.durationMs - MIN_CLIP_DURATION_MS
        val clampedDelta = deltaMs.coerceIn(-maxExtendLeftMs, maxTrimForward)
        if (clampedDelta == 0L) return clips

        val newDuration = target.durationMs - clampedDelta
        val newSourceOffset = target.sourceOffsetMs + clampedDelta

        return clips.map { clip ->
            when {
                clip.clipId == clipId -> clip.copy(
                    startMs = if (rippleEnabled) target.startMs else target.startMs + clampedDelta,
                    durationMs = newDuration,
                    sourceOffsetMs = newSourceOffset,
                )
                rippleEnabled && clip.trackId == target.trackId && clip.startMs > target.startMs ->
                    clip.copy(startMs = (clip.startMs - clampedDelta).coerceAtLeast(0L))
                else -> clip
            }
        }
    }

    /**
     * Trims the out edge of [clipId] by [deltaMs].
     * When [rippleEnabled] is true, subsequent clips on the same track shift by [deltaMs]
     * to close gaps (when shortening) or prevent collisions (when extending).
     */
    fun trimClipEnd(
        clips: List<PreviewLayerSpec>,
        clipId: String,
        deltaMs: Long,
        rippleEnabled: Boolean,
    ): List<PreviewLayerSpec> {
        val target = clips.firstOrNull { it.clipId == clipId } ?: return clips
        val maxDuration = if (rippleEnabled) {
            Long.MAX_VALUE
        } else {
            val nextClipStart = clips
                .filter { it.trackId == target.trackId && it.startMs >= target.endMs }
                .minOfOrNull { it.startMs }
            if (nextClipStart != null) (nextClipStart - target.startMs).coerceAtLeast(MIN_CLIP_DURATION_MS)
            else Long.MAX_VALUE
        }
        val nextDuration = (target.durationMs + deltaMs).coerceIn(MIN_CLIP_DURATION_MS, maxDuration)
        val appliedDelta = nextDuration - target.durationMs
        if (appliedDelta == 0L) return clips

        return clips.map { clip ->
            when {
                clip.clipId == clipId -> clip.copy(durationMs = nextDuration)
                rippleEnabled && clip.trackId == target.trackId && clip.startMs >= target.endMs ->
                    clip.copy(startMs = (clip.startMs + appliedDelta).coerceAtLeast(0L))
                else -> clip
            }
        }
    }

    /**
     * Reorders clips on a track and closes gaps when [rippleEnabled] is true,
     * or preserves non-overlapping positions when [rippleEnabled] is false.
     */
    fun moveClipIndexOnTrack(
        clips: List<PreviewLayerSpec>,
        clipId: String,
        direction: Int,
        rippleEnabled: Boolean,
    ): List<PreviewLayerSpec> {
        val target = clips.firstOrNull { it.clipId == clipId } ?: return clips
        val trackClips = clips
            .filter { it.trackId == target.trackId }
            .sortedBy { it.startMs }
            .toMutableList()

        val oldIndex = trackClips.indexOfFirst { it.clipId == clipId }
        val newIndex = (oldIndex + direction).coerceIn(0, trackClips.lastIndex)
        if (oldIndex == -1 || oldIndex == newIndex) return clips

        val originalSlotStarts = trackClips.map { it.startMs }
        val moved = trackClips.removeAt(oldIndex)
        trackClips.add(newIndex, moved)

        val repacked = if (rippleEnabled) {
            var cursor = 0L
            trackClips.map { clip ->
                val updated = clip.copy(startMs = cursor)
                cursor += clip.durationMs
                updated
            }
        } else {
            var minStart = 0L
            trackClips.mapIndexed { idx, clip ->
                val alignedStart = maxOf(originalSlotStarts[idx], minStart)
                val updated = clip.copy(startMs = alignedStart)
                minStart = updated.endMs
                updated
            }
        }

        val otherClips = clips.filterNot { it.trackId == target.trackId }
        return (otherClips + repacked).sortedWith(compareBy({ it.zIndex }, { it.startMs }))
    }

    fun createMarkerAtPlayhead(
        projectId: String,
        timestampMs: Long,
        existingCount: Int,
    ): TimelineMarker {
        return TimelineMarker(
            id = "mk_${UUID.randomUUID().toString().take(8)}",
            projectId = projectId,
            timestampMs = timestampMs.coerceAtLeast(0L),
            label = "M${existingCount + 1}",
            colorHex = 0xFF00FFFF,
        )
    }

    fun snapTimeToNearestMarker(
        candidateMs: Long,
        markers: List<TimelineMarker>,
        thresholdMs: Long = MARKER_SNAP_THRESHOLD_MS,
    ): Long {
        val nearest = markers.minByOrNull { abs(it.timestampMs - candidateMs) } ?: return candidateMs
        return if (abs(nearest.timestampMs - candidateMs) <= thresholdMs) {
            nearest.timestampMs
        } else {
            candidateMs
        }
    }

    fun findNextMarkerMs(currentMs: Long, markers: List<TimelineMarker>): Long? {
        return markers
            .asSequence()
            .map { it.timestampMs }
            .filter { it > currentMs + 40L }
            .minOrNull()
    }

    fun findPreviousMarkerMs(currentMs: Long, markers: List<TimelineMarker>): Long? {
        return markers
            .asSequence()
            .map { it.timestampMs }
            .filter { it < currentMs - 40L }
            .maxOrNull()
    }

    fun totalTimelineDurationMs(clips: List<PreviewLayerSpec>): Long {
        return clips.maxOfOrNull { it.endMs } ?: 0L
    }

    /**
     * Captures/inserts a freeze-frame clip at [playheadMs].
     * - If playhead lies inside a primary clip (away from edges by >= MIN_CLIP_DURATION_MS),
     *   splits it cleanly and inserts a [freezeDurationMs] freeze segment in between.
     * - Otherwise appends/inserts cleanly at [playheadMs], rippling subsequent clips on that track when enabled.
     */
    fun insertFreezeFrameAtPlayhead(
        clips: List<PreviewLayerSpec>,
        playheadMs: Long,
        snapshotUri: String,
        mediaAspectRatio: Float,
        freezeDurationMs: Long = 2_000L,
        rippleEnabled: Boolean = true,
    ): List<PreviewLayerSpec> {
        val safeFreezeDur = freezeDurationMs.coerceAtLeast(MIN_CLIP_DURATION_MS)
        val primaryAtPlayhead = clips.firstOrNull {
            !it.isOverlay && playheadMs >= it.startMs && playheadMs < it.endMs
        } ?: clips.lastOrNull { !it.isOverlay }

        val targetTrackId = primaryAtPlayhead?.trackId ?: "track_main"
        val zIndex = primaryAtPlayhead?.zIndex ?: 0
        val baseTransform = primaryAtPlayhead?.transform ?: NormalizedTransform()
        val freezeId = "frz_${UUID.randomUUID().toString().take(8)}"

        if (primaryAtPlayhead != null) {
            val localSplit = playheadMs - primaryAtPlayhead.startMs
            if (localSplit >= MIN_CLIP_DURATION_MS &&
                primaryAtPlayhead.durationMs - localSplit >= MIN_CLIP_DURATION_MS
            ) {
                val left = primaryAtPlayhead.copy(durationMs = localSplit)
                val freezeClip = PreviewLayerSpec(
                    clipId = freezeId,
                    trackId = targetTrackId,
                    zIndex = zIndex,
                    mediaUri = primaryAtPlayhead.mediaUri,
                    proxyUri = primaryAtPlayhead.proxyUri,
                    isOverlay = false,
                    startMs = left.endMs,
                    durationMs = safeFreezeDur,
                    sourceOffsetMs = primaryAtPlayhead.sourceOffsetMs + localSplit,
                    mediaAspectRatio = mediaAspectRatio,
                    transform = baseTransform,
                    isFreezeFrame = true,
                    snapshotUri = snapshotUri,
                    transition = ClipTransitionSpec.NONE,
                )
                val right = primaryAtPlayhead.copy(
                    clipId = "${primaryAtPlayhead.clipId}_s_${UUID.randomUUID().toString().take(5)}",
                    startMs = freezeClip.endMs,
                    durationMs = primaryAtPlayhead.durationMs - localSplit,
                    sourceOffsetMs = primaryAtPlayhead.sourceOffsetMs + localSplit,
                )
                val result = ArrayList<PreviewLayerSpec>(clips.size + 2)
                for (clip in clips) {
                    when {
                        clip.clipId == primaryAtPlayhead.clipId -> {
                            result += left
                            result += freezeClip
                            result += right
                        }
                        rippleEnabled && clip.trackId == targetTrackId && clip.startMs > primaryAtPlayhead.startMs ->
                            result += clip.copy(startMs = clip.startMs + safeFreezeDur)
                        else -> result += clip
                    }
                }
                return result
            }
        }

        val insertStart = playheadMs.coerceAtLeast(0L)
        val freezeClip = PreviewLayerSpec(
            clipId = freezeId,
            trackId = targetTrackId,
            zIndex = zIndex,
            mediaUri = primaryAtPlayhead?.mediaUri ?: snapshotUri,
            proxyUri = primaryAtPlayhead?.proxyUri,
            isOverlay = false,
            startMs = insertStart,
            durationMs = safeFreezeDur,
            sourceOffsetMs = primaryAtPlayhead?.sourceOffsetMs ?: 0L,
            mediaAspectRatio = mediaAspectRatio,
            transform = baseTransform,
            isFreezeFrame = true,
            snapshotUri = snapshotUri,
        )
        val shifted = clips.map { clip ->
            if (rippleEnabled && clip.trackId == targetTrackId && clip.startMs >= insertStart) {
                clip.copy(startMs = clip.startMs + safeFreezeDur)
            } else {
                clip
            }
        }
        return (shifted + freezeClip).sortedWith(compareBy({ it.zIndex }, { it.startMs }))
    }

    /**
     * Creates a new customizable Text Overlay layer anchored at [playheadMs] on top overlay track.
     */
    fun createTextOverlayLayer(
        clips: List<PreviewLayerSpec>,
        playheadMs: Long,
        durationMs: Long = 3_000L,
        style: TextOverlayStyle = TextOverlayStyle(),
        projectAspectRatio: Float = 16f / 9f,
        bitmapAspectRatio: Float = 2.6f,
    ): PreviewLayerSpec {
        val topZ = (clips.maxOfOrNull { it.zIndex } ?: 0) + 1
        return PreviewLayerSpec(
            clipId = "txt_${UUID.randomUUID().toString().take(8)}",
            trackId = "track_text",
            zIndex = topZ.coerceAtLeast(10),
            mediaUri = "",
            isOverlay = true,
            startMs = playheadMs.coerceAtLeast(0L),
            durationMs = durationMs.coerceAtLeast(MIN_CLIP_DURATION_MS),
            sourceOffsetMs = 0L,
            mediaAspectRatio = bitmapAspectRatio.coerceIn(0.4f, 8.0f),
            transform = NormalizedTransform(scaleX = 0.42f, scaleY = 0.42f, aspectLocked = true),
            transition = ClipTransitionSpec.NONE,
            textOverlay = style,
        )
    }
}
