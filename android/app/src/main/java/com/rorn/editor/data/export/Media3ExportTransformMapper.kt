package com.rorn.editor.data.export

import android.graphics.Matrix
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.StaticOverlaySettings
import com.rorn.editor.domain.model.NormalizedTransform
import kotlin.math.max

/**
 * Maps [NormalizedTransform] 1:1 into AndroidX Media3 Transformer GL effects
 * so exported MP4/HEVC output matches the interactive OpenGL ES preview pixel-for-pixel.
 */
@OptIn(UnstableApi::class)
object Media3ExportTransformMapper {

    /**
     * For primary video track [EditedMediaItem] effects list:
     * Maps normalized [x, y] offsets (where screen top-left is negative Y in Compose,
     * positive Y in Media3 NDC) and locked/unlocked [scaleX, scaleY] + rotation into a Media3 [MatrixTransformation].
     */
    fun toMatrixTransformation(
        transform: NormalizedTransform,
        projectAspectRatio: Float,
        sourceAspectRatio: Float,
    ): MatrixTransformation {
        val fitScaleX: Float
        val fitScaleY: Float
        if (sourceAspectRatio >= projectAspectRatio) {
            fitScaleX = 1f
            fitScaleY = projectAspectRatio / max(0.01f, sourceAspectRatio)
        } else {
            fitScaleX = sourceAspectRatio / max(0.01f, projectAspectRatio)
            fitScaleY = 1f
        }

        // Pre-build reusable Matrix so Media3 render callback performs zero allocations.
        val exportMatrix = Matrix().apply {
            postScale(transform.scaleX * fitScaleX, transform.scaleY * fitScaleY)
            if (transform.rotationDeg != 0f) {
                postRotate(-transform.rotationDeg)
            }
            // NDC spans [-1, +1] (width = 2.0). Invert Y because Compose Y+ goes down while NDC Y+ goes up.
            postTranslate(transform.x * 2f, -transform.y * 2f)
        }

        return MatrixTransformation { _ -> exportMatrix }
    }

    /**
     * For overlay/sticker/PiP layers composited via Media3 [OverlayEffect].
     */
    fun toOverlaySettings(transform: NormalizedTransform): StaticOverlaySettings {
        val anchorX = (transform.x * 2f).coerceIn(-2f, 2f)
        val anchorY = (-transform.y * 2f).coerceIn(-2f, 2f)
        return StaticOverlaySettings.Builder()
            .setOverlayFrameAnchor(0f, 0f)
            .setBackgroundFrameAnchor(anchorX, anchorY)
            .setScale(transform.scaleX, transform.scaleY)
            .setRotationDegrees(-transform.rotationDeg)
            .setAlphaScale(transform.opacity.coerceIn(0f, 1f))
            .build()
    }

    /** Convenience helper creating a ready-to-attach Media3 [OverlayEffect] list. */
    fun buildOverlayEffect(overlays: List<androidx.media3.effect.TextureOverlay>): OverlayEffect {
        return OverlayEffect(overlays)
    }
}
