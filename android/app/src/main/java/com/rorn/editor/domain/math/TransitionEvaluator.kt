package com.rorn.editor.domain.math

import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.TransitionEasing
import com.rorn.editor.domain.model.TransitionType
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin

/**
 * Mutable, pre-allocated evaluation output populated inside [TransitionEvaluator.evaluateInto]
 * so OpenGL preview and Media3 Transformer export perform ZERO allocations per frame.
 */
data class TransitionFrameParams(
    var isActive: Boolean = false,
    var shaderModeId: Int = 0,
    var visibility: Float = 1f,          // 1 = normal, 0 = fully transitioned away / covered
    var transitionProgress: Float = 0f,  // 0 = fully visible normal frame, 1 = peak transition / hidden
    var translateNormX: Float = 0f,
    var translateNormY: Float = 0f,
    var scaleMultiplier: Float = 1f,
    var rotationDegOffset: Float = 0f,
    var dipColorR: Float = 0f,
    var dipColorG: Float = 0f,
    var dipColorB: Float = 0f,
    var dipAmount: Float = 0f,
    var wipeThreshold: Float = 1f,       // 1 = reveal full clip, 0 = wiped away
    var wipeAngleRad: Float = 0f,
    var glitchAmount: Float = 0f,
) {
    fun resetIdentity() {
        isActive = false
        shaderModeId = 0
        visibility = 1f
        transitionProgress = 0f
        translateNormX = 0f
        translateNormY = 0f
        scaleMultiplier = 1f
        rotationDegOffset = 0f
        dipColorR = 0f
        dipColorG = 0f
        dipColorB = 0f
        dipAmount = 0f
        wipeThreshold = 1f
        wipeAngleRad = 0f
        glitchAmount = 0f
    }
}

/**
 * Shared pure evaluator for full-cycle In -> Hold -> Out transition timing & curves.
 * Identical results are consumed by [RornPreviewGlRenderer] and [RornTransitionGlEffect].
 */
object TransitionEvaluator {

    fun evaluateEasing(easing: TransitionEasing, rawT: Float): Float {
        val t = rawT.coerceIn(0f, 1f)
        return when (easing) {
            TransitionEasing.LINEAR -> t
            TransitionEasing.EASE_IN -> t * t * t
            TransitionEasing.EASE_OUT -> 1f - (1f - t).pow(3f)
            TransitionEasing.EASE_IN_OUT -> if (t < 0.5f) {
                4f * t * t * t
            } else {
                1f - (-2f * t + 2f).pow(3f) * 0.5f
            }
            TransitionEasing.SNAPPY -> {
                // Fast initial launch settling smoothly without overshoot clipping
                val inv = 1f - t
                1f - inv * inv * inv * inv
            }
        }
    }

    /**
     * Evaluates the clip's active transition at [localTimeMs] within [clipDurationMs]:
     * - Entry (In) runs over `[0, inDurationMs]` + first half of `holdDurationMs` held at peak before settling.
     * - Hold / Dwell keeps peak emphasis cleanly without abrupt cut snapping.
     * - Exit (Out) runs over `[clipDurationMs - outDurationMs - holdTail, clipDurationMs]`.
     */
    fun evaluateInto(
        spec: ClipTransitionSpec,
        localTimeMs: Long,
        clipDurationMs: Long,
        out: TransitionFrameParams,
    ) {
        out.resetIdentity()
        if (!spec.isActive || clipDurationMs <= 0L) return

        val maxHalfClip = (clipDurationMs / 2L).coerceAtLeast(1L)
        val inDur = spec.inDurationMs.coerceIn(0L, maxHalfClip)
        val outDur = spec.outDurationMs.coerceIn(0L, maxHalfClip)
        val totalHold = spec.holdDurationMs.coerceIn(0L, (clipDurationMs - inDur - outDur).coerceAtLeast(0L))
        val inHold = totalHold / 2L
        val outHold = totalHold - inHold

        // Check IN window: [0 .. inHold + inDur]
        val inEndMs = inHold + inDur
        // Check OUT window: [clipDurationMs - outDur - outHold .. clipDurationMs]
        val outStartMs = (clipDurationMs - outDur - outHold).coerceAtLeast(inEndMs)

        when {
            inEndMs > 0L && localTimeMs <= inEndMs -> {
                val activeType = spec.inStyle.resolveFor(spec.type)
                // During inHold, transition holds cleanly at peak departure (hidden/peak state = 1f) before arriving over inDur
                val arrivalLinear = if (localTimeMs <= inHold || inDur == 0L) {
                    0f
                } else {
                    ((localTimeMs - inHold).toFloat() / inDur.toFloat()).coerceIn(0f, 1f)
                }
                val easedReveal = evaluateEasing(spec.easing, arrivalLinear) // 0 = hidden/start, 1 = settled
                val intensity = 1f - easedReveal // 1 = peak effect, 0 = normal frame
                applyStyleToParams(
                    type = activeType,
                    intensity = intensity,
                    isEntry = true,
                    out = out,
                )
            }
            localTimeMs >= outStartMs && outStartMs < clipDurationMs -> {
                val activeType = spec.outStyle.resolveFor(spec.type)
                val exitStartActiveMs = clipDurationMs - outHold
                val exitLinear = if (localTimeMs >= exitStartActiveMs || outDur == 0L) {
                    1f
                } else {
                    ((localTimeMs - outStartMs).toFloat() / outDur.toFloat()).coerceIn(0f, 1f)
                }
                val intensity = evaluateEasing(spec.easing, exitLinear) // 0 = normal, 1 = peak exit
                applyStyleToParams(
                    type = activeType,
                    intensity = intensity,
                    isEntry = false,
                    out = out,
                )
            }
        }
    }

    private fun applyStyleToParams(
        type: TransitionType,
        intensity: Float,
        isEntry: Boolean,
        out: TransitionFrameParams,
    ) {
        val k = intensity.coerceIn(0f, 1f)
        out.isActive = k > 0.001f
        out.shaderModeId = type.shaderModeId
        out.transitionProgress = k
        val sign = if (isEntry) -1f else 1f

        when (type) {
            TransitionType.NONE -> out.resetIdentity()
            TransitionType.CROSS_DISSOLVE -> {
                out.visibility = 1f - k
            }
            TransitionType.DIP_TO_BLACK -> {
                out.dipColorR = 0f
                out.dipColorG = 0f
                out.dipColorB = 0f
                out.dipAmount = k
            }
            TransitionType.DIP_TO_CYAN -> {
                out.dipColorR = 0f
                out.dipColorG = 1f
                out.dipColorB = 1f
                out.dipAmount = k * 0.92f
            }
            TransitionType.SLIDE_LEFT -> {
                out.translateNormX = if (isEntry) k else -k
                out.visibility = 1f - k * 0.15f
            }
            TransitionType.SLIDE_RIGHT -> {
                out.translateNormX = if (isEntry) -k else k
                out.visibility = 1f - k * 0.15f
            }
            TransitionType.SLIDE_UP -> {
                out.translateNormY = if (isEntry) k else -k
                out.visibility = 1f - k * 0.15f
            }
            TransitionType.SLIDE_DOWN -> {
                out.translateNormY = if (isEntry) -k else k
                out.visibility = 1f - k * 0.15f
            }
            TransitionType.PUSH -> {
                out.translateNormX = if (isEntry) k else -k
            }
            TransitionType.WIPE_HORIZONTAL -> {
                out.wipeAngleRad = 0f
                out.wipeThreshold = 1f - k
            }
            TransitionType.WIPE_VERTICAL -> {
                out.wipeAngleRad = (PI / 2.0).toFloat()
                out.wipeThreshold = 1f - k
            }
            TransitionType.WIPE_DIAGONAL -> {
                out.wipeAngleRad = (PI / 4.0).toFloat()
                out.wipeThreshold = 1f - k
            }
            TransitionType.ZOOM_IN -> {
                out.scaleMultiplier = if (isEntry) 1f + k * 0.65f else 1f - k * 0.65f
                out.visibility = 1f - k
            }
            TransitionType.ZOOM_OUT -> {
                out.scaleMultiplier = if (isEntry) (1f - k * 0.55f) else (1f + k * 0.65f)
                out.visibility = 1f - k
            }
            TransitionType.SPIN_WHIP -> {
                out.rotationDegOffset = sign * k * 145f
                out.scaleMultiplier = 1f + sin(k * PI).toFloat() * 0.35f
                out.visibility = 1f - k * 0.75f
            }
            TransitionType.GLITCH_FLASH -> {
                out.glitchAmount = k
                out.dipColorR = 0.25f
                out.dipColorG = 1f
                out.dipColorB = 1f
                out.dipAmount = sin(k * PI).toFloat() * 0.45f * (0.5f + 0.5f * cos(k * 20f))
                out.visibility = 1f - k * 0.2f
            }
        }
    }
}
