package com.rorn.editor.domain.model

import kotlin.math.roundToInt

/**
 * Differentiates auto-save debounce urgency so structural timeline operations commit
 * quickly while continuous touch drags/sliders coalesce without SQLite write storms.
 */
enum class EditUrgency {
    /** Standard discrete edit (default 1000ms debounce). */
    NORMAL,
    /** Structural timeline ops: split, delete, ripple trim, reorder, marker drop, center reset. */
    MAJOR,
    /** Continuous gesture drag/pinch, micro-nudges, preset strength slider. */
    CONTINUOUS,
}

enum class AutoSaveStatus {
    IDLE,
    DIRTY_PENDING,
    SAVING,
    SAVED,
    ERROR,
}

/**
 * Tunable timing parameters for RORN's change-driven auto-save system.
 */
data class AutoSaveTimingConfig(
    val defaultDebounceMs: Long = 1_000L,
    val majorEditDebounceMs: Long = 450L,
    val continuousEditDebounceMs: Long = 1_000L,
    val maxWaitCapMs: Long = 5_000L,
    val savedBadgeHoldMs: Long = 1_400L,
) {
    fun debounceFor(urgency: EditUrgency): Long = when (urgency) {
        EditUrgency.NORMAL -> defaultDebounceMs
        EditUrgency.MAJOR -> majorEditDebounceMs
        EditUrgency.CONTINUOUS -> continuousEditDebounceMs
    }.coerceAtLeast(0L)
}

data class AutoSaveUiState(
    val status: AutoSaveStatus = AutoSaveStatus.IDLE,
    val hasUnsavedChanges: Boolean = false,
    val lastSavedAtMs: Long? = null,
    val pendingDebounceMs: Long? = null,
)

/**
 * Deterministic structural content fingerprint used to gate auto-save strictly on real
 * project mutations and skip redundant Room writes if an edit reverts to the exact saved state.
 */
object ProjectSnapshotFingerprint {

    fun compute(
        layers: List<PreviewLayerSpec>,
        markers: List<TimelineMarker>,
        selectedPresetId: String,
        presetIntensity: Float,
        rippleModeEnabled: Boolean,
        loopRegion: LoopRegion,
        snapshots: List<FrameSnapshot> = emptyList(),
        proxyMode: ProxyMode = ProxyMode.AUTO_DRAFT,
    ): Long {
        var h = 1469598103934665603L // FNV-1a 64-bit offset basis
        fun mixLong(v: Long) {
            h = (h xor v) * 1099511628211L
        }
        fun mixInt(v: Int) = mixLong(v.toLong())
        fun mixFloat(v: Float) = mixInt((v * 10_000f).roundToInt())
        fun mixString(s: String) {
            mixInt(s.length)
            for (i in s.indices) {
                mixInt(s[i].code)
            }
        }

        mixInt(layers.size)
        for (layer in layers) {
            mixString(layer.clipId)
            mixString(layer.trackId)
            mixInt(layer.zIndex)
            mixString(layer.mediaUri)
            mixString(layer.proxyUri ?: "")
            mixInt(if (layer.isOverlay) 1 else 0)
            mixInt(if (layer.isFreezeFrame) 1 else 0)
            mixString(layer.snapshotUri ?: "")
            mixLong(layer.startMs)
            mixLong(layer.durationMs)
            mixLong(layer.sourceOffsetMs)
            mixFloat(layer.mediaAspectRatio)
            val tf = layer.transform
            mixFloat(tf.x)
            mixFloat(tf.y)
            mixFloat(tf.scaleX)
            mixFloat(tf.scaleY)
            mixFloat(tf.rotationDeg)
            mixFloat(tf.opacity)
            mixInt(if (tf.aspectLocked) 1 else 0)
            val tr = layer.transition
            mixInt(tr.type.ordinal)
            mixInt(tr.inStyle.ordinal)
            mixInt(tr.outStyle.ordinal)
            mixLong(tr.inDurationMs)
            mixLong(tr.holdDurationMs)
            mixLong(tr.outDurationMs)
            mixInt(tr.easing.ordinal)
            val tx = layer.textOverlay
            if (tx != null) {
                mixInt(1)
                mixString(tx.text)
                mixInt(tx.fontFamily.ordinal)
                mixFloat(tx.fontSizeSp)
                mixLong(tx.textColorHex)
                mixLong(tx.strokeColorHex)
                mixFloat(tx.strokeWidthDp)
                mixInt(if (tx.shadowEnabled) 1 else 0)
                mixFloat(tx.shadowRadiusDp)
                mixLong(tx.shadowColorHex)
                mixInt(if (tx.backingPillEnabled) 1 else 0)
                mixLong(tx.backingPillColorHex)
                mixInt(tx.alignment.ordinal)
                mixFloat(tx.letterSpacingEm)
            } else {
                mixInt(0)
            }
        }

        mixInt(markers.size)
        for (mk in markers) {
            mixString(mk.id)
            mixLong(mk.timestampMs)
            mixString(mk.label)
        }

        mixInt(snapshots.size)
        for (snap in snapshots) {
            mixString(snap.id)
            mixLong(snap.timestampMs)
            mixString(snap.imageUri)
            mixString(snap.label)
        }

        mixString(selectedPresetId)
        mixFloat(presetIntensity)
        mixInt(if (rippleModeEnabled) 1 else 0)
        mixLong(loopRegion.inMs)
        mixLong(loopRegion.outMs)
        mixInt(if (loopRegion.enabled) 1 else 0)
        mixInt(proxyMode.ordinal)

        return h
    }
}
