package com.rorn.editor.data.export

import android.content.Context
import android.opengl.GLES20
import androidx.annotation.OptIn
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.math.TransitionEvaluator
import com.rorn.editor.domain.math.TransitionFrameParams
import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.NormalizedTransform

/**
 * Media3 [GlEffect] executing RORN's full-cycle In -> Hold -> Out transition shader & transforms
 * inside [Transformer], sharing [TransitionEvaluator] 1:1 with [RornPreviewGlRenderer].
 */
@OptIn(UnstableApi::class)
class RornTransitionGlEffect(
    private val spec: ClipTransitionSpec,
    private val clipDurationMs: Long,
    private val projectAspectRatio: Float,
) : GlEffect {

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = !spec.isActive

    override fun toGlShaderProgram(
        context: Context,
        useHdr: Boolean,
    ): GlShaderProgram {
        return RornTransitionShaderProgram(
            spec = spec,
            clipDurationMs = clipDurationMs,
            projectAspectRatio = projectAspectRatio,
            useHdr = useHdr,
        )
    }
}

@OptIn(UnstableApi::class)
private class RornTransitionShaderProgram(
    private val spec: ClipTransitionSpec,
    private val clipDurationMs: Long,
    private val projectAspectRatio: Float,
    useHdr: Boolean,
) : BaseGlShaderProgram(useHdr, /* texturePoolCapacity = */ 1) {

    private val glProgram: GlProgram = run {
        var program: GlProgram? = null
        try {
            program = GlProgram(VERTEX_SHADER, FRAGMENT_SHADER).apply {
                setBufferAttribute(
                    "aFramePosition",
                    GlUtil.getNormalizedCoordinateBounds(),
                    GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE,
                )
            }
            program
        } catch (e: GlUtil.GlException) {
            runCatching { program?.delete() }
            throw VideoFrameProcessingException(e)
        }
    }

    private val mvpMatrix = FloatArray(16)
    private val transitionParams = TransitionFrameParams()

    override fun configure(inputWidth: Int, inputHeight: Int): Size {
        return Size(inputWidth, inputHeight)
    }

    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
        try {
            val localMs = (presentationTimeUs / 1_000L).coerceAtLeast(0L)
            TransitionEvaluator.evaluateInto(
                spec = spec,
                localTimeMs = localMs,
                clipDurationMs = clipDurationMs,
                out = transitionParams,
            )

            CoordinateMapper.fillOpenGlMvpMatrix(
                outMatrix4x4 = mvpMatrix,
                transform = NormalizedTransform(
                    x = transitionParams.translateNormX,
                    y = transitionParams.translateNormY,
                    scaleX = transitionParams.scaleMultiplier,
                    scaleY = transitionParams.scaleMultiplier,
                    rotationDeg = transitionParams.rotationDegOffset,
                ),
                projectAspectRatio = projectAspectRatio,
                layerMediaAspectRatio = projectAspectRatio,
            )

            GLES20.glClearColor(0f, 0f, 0f, 1f)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

            glProgram.use()
            glProgram.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
            glProgram.setFloatsUniform("uMvpMatrix", mvpMatrix)
            glProgram.setFloatUniform("uVisibility", transitionParams.visibility.coerceIn(0f, 1f))
            glProgram.setFloatUniform("uWipeThreshold", transitionParams.wipeThreshold)
            glProgram.setFloatUniform("uWipeAngleRad", transitionParams.wipeAngleRad)
            glProgram.setFloatsUniform(
                "uDipColor",
                floatArrayOf(
                    transitionParams.dipColorR,
                    transitionParams.dipColorG,
                    transitionParams.dipColorB,
                ),
            )
            glProgram.setFloatUniform("uDipAmount", transitionParams.dipAmount)
            glProgram.setFloatUniform("uGlitchAmount", transitionParams.glitchAmount)
            glProgram.setFloatUniform("uTransitionProgress", transitionParams.transitionProgress)
            glProgram.bindAttributesAndUniforms()
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        } catch (e: GlUtil.GlException) {
            throw VideoFrameProcessingException(e, presentationTimeUs)
        }
    }

    override fun release() {
        super.release()
        try {
            glProgram.delete()
        } catch (e: GlUtil.GlException) {
            throw VideoFrameProcessingException(e)
        }
    }

    private companion object {
        const val VERTEX_SHADER = """
            uniform mat4 uMvpMatrix;
            attribute vec4 aFramePosition;
            varying vec2 vTexSamplingCoord;
            void main() {
                gl_Position = uMvpMatrix * aFramePosition;
                vTexSamplingCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
            }
        """

        const val FRAGMENT_SHADER = """
            precision mediump float;
            uniform sampler2D uTexSampler;
            uniform float uVisibility;
            uniform float uWipeThreshold;
            uniform float uWipeAngleRad;
            uniform vec3 uDipColor;
            uniform float uDipAmount;
            uniform float uGlitchAmount;
            uniform float uTransitionProgress;
            varying vec2 vTexSamplingCoord;

            void main() {
                vec2 uv = vTexSamplingCoord;
                vec4 src;
                if (uGlitchAmount > 0.001) {
                    float band = floor(uv.y * 18.0);
                    float stepTime = floor(uTransitionProgress * 24.0);
                    float noise = fract(sin(band * 78.233 + stepTime * 19.13) * 43758.5453) - 0.5;
                    float shift = noise * 0.09 * uGlitchAmount;
                    float r = texture2D(uTexSampler, clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
                    vec4 center = texture2D(uTexSampler, clamp(uv + vec2(shift * 0.35, 0.0), 0.0, 1.0));
                    float b = texture2D(uTexSampler, clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;
                    src = vec4(r, center.g, b, center.a);
                } else {
                    src = texture2D(uTexSampler, uv);
                }

                vec3 rgb = src.rgb;
                if (uDipAmount > 0.001) {
                    rgb = mix(rgb, uDipColor, clamp(uDipAmount, 0.0, 1.0));
                }

                float wipeAlpha = 1.0;
                if (uWipeThreshold < 0.999) {
                    vec2 dir = vec2(cos(uWipeAngleRad), sin(uWipeAngleRad));
                    float proj = dot(uv - vec2(0.5), dir) / (abs(dir.x) + abs(dir.y) + 0.0001) + 0.5;
                    wipeAlpha = smoothstep(uWipeThreshold + 0.015, uWipeThreshold - 0.015, proj);
                }

                float finalAlpha = clamp(uVisibility * wipeAlpha, 0.0, 1.0);
                gl_FragColor = vec4(rgb * finalAlpha, src.a * finalAlpha);
            }
        """
    }
}
