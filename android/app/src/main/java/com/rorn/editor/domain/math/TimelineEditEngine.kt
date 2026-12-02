package com.rorn.editor.domain.math

import com.rorn.editor.domain.model.PreviewLayerSpec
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
        val maxTrimForward = target.durationMs - MIN_CLIP_DURATION_MS
        val minTrimBackward = -minOf(target.sourceOffsetMs, target.startMs)
        val clampedDelta = deltaMs.coerceIn(minTrimBackward, maxTrimForward)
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
        val nextDuration = (target.durationMs + deltaMs).coerceAtLeast(MIN_CLIP_DURATION_MS)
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
     * Reorders clips on a track and closes gaps when [rippleEnabled] is true.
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
            // Swap start times with adjacent clip
            val a = trackClips[oldIndex]
            val b = trackClips[newIndex]
            trackClips[oldIndex] = a.copy(startMs = b.startMs)
            trackClips[newIndex] = b.copy(startMs = a.startMs)
            trackClips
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
}
