package com.rorn.editor.domain.math

import com.rorn.editor.domain.model.CornerHandle
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.domain.model.SnapGuideState
import com.rorn.editor.domain.model.SnapMutationResult
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Pure, allocation-free-friendly coordinate mapper bridging:
 * 1) Android Compose screen touch coordinates (px inside view)
 * 2) Active PreviewViewportFrame coordinates (px inside aspect-fitted video box)
 * 3) Normalized project clip coordinates ([NormalizedTransform]) persisted to Room DB
 * 4) OpenGL ES MVP FloatArray(16) and Media3 export matrices.
 */
object CoordinateMapper {

    const val MIN_SCALE = 0.12f
    const val MAX_SCALE = 4.5f
    const val DEFAULT_SNAP_THRESHOLD = 0.018f
    const val MICRO_NUDGE_POS_STEP = 0.005f
    const val MICRO_NUDGE_SCALE_STEP = 0.02f
    private const val HANDLE_HIT_RADIUS_PX = 42f

    /**
     * Computes an aspect-fitted [PreviewViewportFrame] inside an arbitrary container size.
     */
    fun computeViewportFrame(
        containerWidthPx: Float,
        containerHeightPx: Float,
        projectAspectRatio: Float,
    ): PreviewViewportFrame {
        if (containerWidthPx <= 0f || containerHeightPx <= 0f || projectAspectRatio <= 0f) {
            return PreviewViewportFrame(0f, 0f, 1f, 1f)
        }
        val containerAspect = containerWidthPx / containerHeightPx
        val width: Float
        val height: Float
        if (containerAspect > projectAspectRatio) {
            height = containerHeightPx
            width = height * projectAspectRatio
        } else {
            width = containerWidthPx
            height = width / projectAspectRatio
        }
        val left = (containerWidthPx - width) * 0.5f
        val top = (containerHeightPx - height) * 0.5f
        return PreviewViewportFrame(leftPx = left, topPx = top, widthPx = width, heightPx = height)
    }

    /**
     * Converts a 1-finger drag delta in Compose screen pixels into normalized clip offset,
     * applying optional center and frame-edge magnetic snapping.
     */
    fun applyDrag(
        current: NormalizedTransform,
        deltaXPx: Float,
        deltaYPx: Float,
        viewport: PreviewViewportFrame,
        snapEnabled: Boolean,
        threshold: Float = DEFAULT_SNAP_THRESHOLD,
    ): SnapMutationResult {
        if (viewport.widthPx <= 1f || viewport.heightPx <= 1f) {
            return SnapMutationResult(current, SnapGuideState.NONE)
        }
        val rawX = (current.x + deltaXPx / viewport.widthPx).coerceIn(-1.5f, 1.5f)
        val rawY = (current.y + deltaYPx / viewport.heightPx).coerceIn(-1.5f, 1.5f)
        return resolveSnap(current.copy(x = rawX, y = rawY), snapEnabled, threshold)
    }

    /**
     * Applies simultaneous 2-finger pinch zoom and midpoint pan smoothly while respecting
     * [NormalizedTransform.aspectLocked] and optional snapping.
     */
    fun applyPinchAndPan(
        current: NormalizedTransform,
        zoomFactor: Float,
        panDeltaXPx: Float,
        panDeltaYPx: Float,
        viewport: PreviewViewportFrame,
        snapEnabled: Boolean,
        zoomXFactor: Float = zoomFactor,
        zoomYFactor: Float = zoomFactor,
        threshold: Float = DEFAULT_SNAP_THRESHOLD,
    ): SnapMutationResult {
        if (viewport.widthPx <= 1f || viewport.heightPx <= 1f) {
            return SnapMutationResult(current, SnapGuideState.NONE)
        }
        val nextScaleX: Float
        val nextScaleY: Float
        if (current.aspectLocked) {
            nextScaleX = clampScale(current.scaleX * zoomFactor)
            nextScaleY = clampScale(current.scaleY * zoomFactor)
        } else {
            nextScaleX = clampScale(current.scaleX * zoomXFactor)
            nextScaleY = clampScale(current.scaleY * zoomYFactor)
        }
        val rawX = (current.x + panDeltaXPx / viewport.widthPx).coerceIn(-1.5f, 1.5f)
        val rawY = (current.y + panDeltaYPx / viewport.heightPx).coerceIn(-1.5f, 1.5f)
        return resolveSnap(
            current.copy(x = rawX, y = rawY, scaleX = nextScaleX, scaleY = nextScaleY),
            snapEnabled,
            threshold,
        )
    }

    /**
     * Scales a clip when dragging one of the 4 neon corner handles.
     * - If [NormalizedTransform.aspectLocked] is true, scales [scaleX] and [scaleY] proportionally.
     * - If unlocked, adjusts [scaleX] and [scaleY] independently along the clip's local axes
     *   without exploding when pointer passes near a local axis.
     */
    fun applyCornerResize(
        current: NormalizedTransform,
        pointerXPx: Float,
        pointerYPx: Float,
        startPointerXPx: Float,
        startPointerYPx: Float,
        viewport: PreviewViewportFrame,
    ): SnapMutationResult {
        val cx = viewport.centerXPx + current.x * viewport.widthPx
        val cy = viewport.centerYPx + current.y * viewport.heightPx

        if (current.aspectLocked) {
            val startDist = max(24f, hypot(startPointerXPx - cx, startPointerYPx - cy))
            val curDist = max(24f, hypot(pointerXPx - cx, pointerYPx - cy))
            val ratio = (curDist / startDist).coerceIn(0.5f, 2.0f)
            val nextScaleX = clampScale(current.scaleX * ratio)
            val actualRatio = if (current.scaleX > 0.001f) nextScaleX / current.scaleX else 1f
            val nextScaleY = clampScale(current.scaleY * actualRatio)
            return SnapMutationResult(
                transform = current.copy(scaleX = nextScaleX, scaleY = nextScaleY),
                guides = SnapGuideState.NONE,
            )
        }

        // Non-uniform resize along rotated clip axes with safe minimum projection denominator
        val rad = Math.toRadians(-current.rotationDeg.toDouble())
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()

        val startDx = startPointerXPx - cx
        val startDy = startPointerYPx - cy
        val curDx = pointerXPx - cx
        val curDy = pointerYPx - cy

        val minHalfPx = 24f
        val startLocalX = max(minHalfPx, abs(startDx * c - startDy * s))
        val startLocalY = max(minHalfPx, abs(startDx * s + startDy * c))
        val curLocalX = max(minHalfPx, abs(curDx * c - curDy * s))
        val curLocalY = max(minHalfPx, abs(curDx * s + curDy * c))

        val ratioX = (curLocalX / startLocalX).coerceIn(0.5f, 2.0f)
        val ratioY = (curLocalY / startLocalY).coerceIn(0.5f, 2.0f)
        val nextScaleX = clampScale(current.scaleX * ratioX)
        val nextScaleY = clampScale(current.scaleY * ratioY)

        return SnapMutationResult(
            transform = current.copy(scaleX = nextScaleX, scaleY = nextScaleY),
            guides = SnapGuideState.NONE,
        )
    }

    /**
     * Applies fine-tune micro-nudge increments for pixel-accurate touch positioning & sizing.
     */
    fun applyMicroNudge(
        current: NormalizedTransform,
        deltaNormX: Float = 0f,
        deltaNormY: Float = 0f,
        deltaScale: Float = 0f,
        snapEnabled: Boolean = true,
    ): SnapMutationResult {
        val nextX = (current.x + deltaNormX).coerceIn(-1.5f, 1.5f)
        val nextY = (current.y + deltaNormY).coerceIn(-1.5f, 1.5f)
        val nextScaleX = clampScale(current.scaleX + deltaScale)
        val nextScaleY = if (current.aspectLocked) {
            val ratio = if (current.scaleX > 0.001f) nextScaleX / current.scaleX else 1f
            clampScale(current.scaleY * ratio)
        } else {
            clampScale(current.scaleY + deltaScale)
        }
        return resolveSnap(
            transform = current.copy(
                x = nextX,
                y = nextY,
                scaleX = nextScaleX,
                scaleY = nextScaleY,
            ),
            snapEnabled = snapEnabled,
        )
    }

    /**
     * Resets clip position & scale to exact canvas center at 1.0x while preserving opacity & lock flag.
     */
    fun resetToCenter(current: NormalizedTransform): NormalizedTransform {
        return NormalizedTransform.centered(
            opacity = current.opacity,
            aspectLocked = current.aspectLocked,
        )
    }

    /**
     * Snaps X/Y either to canvas center (0f) or flush against any of the 4 outer edges
     * based on the clip's scaled half-width / half-height.
     */
    fun resolveSnap(
        transform: NormalizedTransform,
        snapEnabled: Boolean,
        threshold: Float = DEFAULT_SNAP_THRESHOLD,
    ): SnapMutationResult {
        if (!snapEnabled) return SnapMutationResult(transform, SnapGuideState.NONE)

        val halfExtentX = (transform.scaleX * 0.5f).coerceAtLeast(0.05f)
        val halfExtentY = (transform.scaleY * 0.5f).coerceAtLeast(0.05f)
        val leftSnapTarget = -0.5f + halfExtentX
        val rightSnapTarget = 0.5f - halfExtentX
        val topSnapTarget = -0.5f + halfExtentY
        val bottomSnapTarget = 0.5f - halfExtentY

        var x = transform.x
        var y = transform.y
        var centerX = false
        var centerY = false
        var leftEdge = false
        var rightEdge = false
        var topEdge = false
        var bottomEdge = false

        when {
            abs(x) <= threshold -> {
                x = 0f
                centerX = true
            }
            abs(x - leftSnapTarget) <= threshold -> {
                x = leftSnapTarget
                leftEdge = true
            }
            abs(x - rightSnapTarget) <= threshold -> {
                x = rightSnapTarget
                rightEdge = true
            }
        }

        when {
            abs(y) <= threshold -> {
                y = 0f
                centerY = true
            }
            abs(y - topSnapTarget) <= threshold -> {
                y = topSnapTarget
                topEdge = true
            }
            abs(y - bottomSnapTarget) <= threshold -> {
                y = bottomSnapTarget
                bottomEdge = true
            }
        }

        return SnapMutationResult(
            transform = transform.copy(x = x, y = y),
            guides = SnapGuideState(
                centerX = centerX,
                centerY = centerY,
                leftEdge = leftEdge,
                rightEdge = rightEdge,
                topEdge = topEdge,
                bottomEdge = bottomEdge,
            ),
        )
    }

    fun computeAspectFitScale(
        projectAspectRatio: Float,
        layerMediaAspectRatio: Float,
    ): Pair<Float, Float> {
        val safeProj = max(0.01f, projectAspectRatio)
        val safeMedia = max(0.01f, layerMediaAspectRatio)
        return if (safeMedia >= safeProj) {
            1f to (safeProj / safeMedia)
        } else {
            (safeMedia / safeProj) to 1f
        }
    }

    /**
     * Hit-tests the 4 corner resize handles of the currently selected clip in Compose view pixels.
     */
    fun hitTestCornerHandle(
        touchXPx: Float,
        touchYPx: Float,
        transform: NormalizedTransform,
        viewport: PreviewViewportFrame,
        projectAspectRatio: Float = 0f,
        layerMediaAspectRatio: Float = 0f,
    ): CornerHandle? {
        val corners = computeScreenCorners(
            transform = transform,
            viewport = viewport,
            projectAspectRatio = projectAspectRatio,
            layerMediaAspectRatio = layerMediaAspectRatio,
        )
        var best: CornerHandle? = null
        var bestDist = HANDLE_HIT_RADIUS_PX
        for (i in 0 until 4) {
            val dist = hypot(touchXPx - corners[i * 2], touchYPx - corners[i * 2 + 1])
            if (dist <= bestDist) {
                bestDist = dist
                best = CornerHandle.entries[i]
            }
        }
        return best
    }

    /**
     * Finds the topmost visible layer under a screen touch point (ordered highest zIndex first).
     */
    fun hitTestTopLayer(
        touchXPx: Float,
        touchYPx: Float,
        layersTopToBottom: List<PreviewLayerSpec>,
        viewport: PreviewViewportFrame,
        projectAspectRatio: Float = 0f,
    ): PreviewLayerSpec? {
        for (layer in layersTopToBottom) {
            if (isPointInsideLayer(
                    touchXPx = touchXPx,
                    touchYPx = touchYPx,
                    transform = layer.transform,
                    viewport = viewport,
                    projectAspectRatio = projectAspectRatio,
                    layerMediaAspectRatio = layer.mediaAspectRatio,
                )
            ) {
                return layer
            }
        }
        return null
    }

    private fun isPointInsideLayer(
        touchXPx: Float,
        touchYPx: Float,
        transform: NormalizedTransform,
        viewport: PreviewViewportFrame,
        projectAspectRatio: Float = 0f,
        layerMediaAspectRatio: Float = 0f,
    ): Boolean {
        val cx = viewport.centerXPx + transform.x * viewport.widthPx
        val cy = viewport.centerYPx + transform.y * viewport.heightPx
        val rad = Math.toRadians(-transform.rotationDeg.toDouble())
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()
        val dx = touchXPx - cx
        val dy = touchYPx - cy
        val localX = dx * c - dy * s
        val localY = dx * s + dy * c
        val (fitX, fitY) = if (projectAspectRatio > 0f && layerMediaAspectRatio > 0f) {
            computeAspectFitScale(projectAspectRatio, layerMediaAspectRatio)
        } else {
            1f to 1f
        }
        val halfW = (viewport.widthPx * transform.scaleX * fitX) * 0.5f
        val halfH = (viewport.heightPx * transform.scaleY * fitY) * 0.5f
        return abs(localX) <= halfW && abs(localY) <= halfH
    }

    /**
     * Returns [TLx, TLy, TRx, TRy, BLx, BLy, BRx, BRy] in screen pixels matching [CornerHandle] order.
     */
    fun computeScreenCorners(
        transform: NormalizedTransform,
        viewport: PreviewViewportFrame,
        projectAspectRatio: Float = 0f,
        layerMediaAspectRatio: Float = 0f,
    ): FloatArray {
        val cx = viewport.centerXPx + transform.x * viewport.widthPx
        val cy = viewport.centerYPx + transform.y * viewport.heightPx
        val (fitX, fitY) = if (projectAspectRatio > 0f && layerMediaAspectRatio > 0f) {
            computeAspectFitScale(projectAspectRatio, layerMediaAspectRatio)
        } else {
            1f to 1f
        }
        val hw = (viewport.widthPx * transform.scaleX * fitX) * 0.5f
        val hh = (viewport.heightPx * transform.scaleY * fitY) * 0.5f
        val rad = Math.toRadians(transform.rotationDeg.toDouble())
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()

        fun rotX(lx: Float, ly: Float) = cx + lx * c - ly * s
        fun rotY(lx: Float, ly: Float) = cy + lx * s + ly * c

        return floatArrayOf(
            rotX(-hw, -hh), rotY(-hw, -hh), // TOP_LEFT
            rotX(hw, -hh), rotY(hw, -hh),   // TOP_RIGHT
            rotX(-hw, hh), rotY(-hw, hh),   // BOTTOM_LEFT
            rotX(hw, hh), rotY(hw, hh),     // BOTTOM_RIGHT
        )
    }

    /**
     * Populates a pre-allocated 4x4 column-major OpenGL MVP matrix without allocating arrays.
     * Rotation is evaluated in isotropic pixel-proportional space (scale X by [projectAspectRatio],
     * rotate, then unscale X by 1/[projectAspectRatio]) so rotated clips never shear when
     * project aspect ratio != 1.0 (e.g., 16:9 or 9:16).
     */
    fun fillOpenGlMvpMatrix(
        outMatrix4x4: FloatArray,
        transform: NormalizedTransform,
        projectAspectRatio: Float,
        layerMediaAspectRatio: Float,
    ) {
        val pAspect = max(0.01f, projectAspectRatio)
        val (aspectFitX, aspectFitY) = computeAspectFitScale(pAspect, layerMediaAspectRatio)

        val sx = transform.scaleX * aspectFitX
        val sy = transform.scaleY * aspectFitY
        val rad = Math.toRadians(-transform.rotationDeg.toDouble())
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()

        val tx = transform.x * 2f
        val ty = -transform.y * 2f

        // Column-major 4x4: T(tx, ty) * S(1/pAspect, 1) * Rz(rad) * S(pAspect, 1) * S(sx, sy)
        outMatrix4x4[0] = c * sx
        outMatrix4x4[1] = s * sx * pAspect
        outMatrix4x4[2] = 0f
        outMatrix4x4[3] = 0f

        outMatrix4x4[4] = -(s * sy) / pAspect
        outMatrix4x4[5] = c * sy
        outMatrix4x4[6] = 0f
        outMatrix4x4[7] = 0f

        outMatrix4x4[8] = 0f
        outMatrix4x4[9] = 0f
        outMatrix4x4[10] = 1f
        outMatrix4x4[11] = 0f

        outMatrix4x4[12] = tx
        outMatrix4x4[13] = ty
        outMatrix4x4[14] = 0f
        outMatrix4x4[15] = 1f
    }

    fun clampScale(value: Float): Float = min(MAX_SCALE, max(MIN_SCALE, value))
}
