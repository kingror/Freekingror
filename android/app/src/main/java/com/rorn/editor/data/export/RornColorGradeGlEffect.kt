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
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.StudioLutCurve
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Media3 [GlEffect] executing RORN's exact preview LUT + exposure/contrast/saturation pipeline
 * inside [Transformer] so exported MP4/HEVC frames match Rec.709 Natural, Teal & Orange,
 * Kodak 2383 Print, Fuji Eterna Soft, and Vintage grades 1:1.
 */
@OptIn(UnstableApi::class)
class RornColorGradeGlEffect(
    private val grade: ColorGradeSpec,
) : GlEffect {

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean {
        return grade.lutId == "none" &&
            abs(grade.exposure - 1f) < 0.002f &&
            abs(grade.contrast - 1f) < 0.002f &&
            abs(grade.saturation - 1f) < 0.002f &&
            grade.lutIntensity < 0.002f
    }

    override fun toGlShaderProgram(
        context: Context,
        useHdr: Boolean,
    ): GlShaderProgram {
        return RornColorGradeShaderProgram(grade = grade, useHdr = useHdr)
    }
}

@OptIn(UnstableApi::class)
private class RornColorGradeShaderProgram(
    private val grade: ColorGradeSpec,
    useHdr: Boolean,
) : BaseGlShaderProgram(useHdr, /* texturePoolCapacity = */ 1) {

    private val glProgram: GlProgram
    private val lutTexId: Int

    init {
        var createdProgram: GlProgram? = null
        try {
            createdProgram = GlProgram(VERTEX_SHADER, FRAGMENT_SHADER).apply {
                setBufferAttribute(
                    "aFramePosition",
                    GlUtil.getNormalizedCoordinateBounds(),
                    GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE,
                )
            }
            val baked = bakeLutTexture(grade.lutId)
            if (baked == 0) {
                throw VideoFrameProcessingException("Unable to allocate 1D LUT GPU texture.")
            }
            glProgram = createdProgram
            lutTexId = baked
        } catch (e: GlUtil.GlException) {
            runCatching { createdProgram?.delete() }
            throw VideoFrameProcessingException(e)
        } catch (t: Throwable) {
            runCatching { createdProgram?.delete() }
            if (t is VideoFrameProcessingException) throw t
            throw VideoFrameProcessingException(t)
        }
    }

    override fun configure(inputWidth: Int, inputHeight: Int): Size {
        return Size(inputWidth, inputHeight)
    }

    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
        try {
            glProgram.use()
            glProgram.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
            glProgram.setSamplerTexIdUniform("uLutSampler", lutTexId, 1)
            glProgram.setFloatUniform("uExposure", grade.exposure)
            glProgram.setFloatUniform("uContrast", grade.contrast)
            glProgram.setFloatUniform("uSaturation", grade.saturation)
            glProgram.setFloatUniform("uLutIntensity", grade.lutIntensity)
            glProgram.bindAttributesAndUniforms()
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        } catch (e: GlUtil.GlException) {
            throw VideoFrameProcessingException(e, presentationTimeUs)
        }
    }

    override fun release() {
        super.release()
        if (lutTexId != 0) {
            GLES20.glDeleteTextures(1, intArrayOf(lutTexId), 0)
        }
        try {
            glProgram.delete()
        } catch (e: GlUtil.GlException) {
            throw VideoFrameProcessingException(e)
        }
    }

    private fun bakeLutTexture(lutId: String): Int {
        val buffer = ByteBuffer.allocateDirect(256 * 4).order(ByteOrder.nativeOrder())
        for (i in 0 until 256) {
            val t = i / 255f
            val (r, g, b) = StudioLutCurve.computeRgb(lutId, t)
            buffer.put((r * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((g * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((b * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put(255.toByte())
        }
        buffer.flip()

        val ids = IntArray(1)
        GLES20.glGenTextures(1, ids, 0)
        val texId = ids[0]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexImage2D(
            GLES20.GL_TEXTURE_2D,
            0,
            GLES20.GL_RGBA,
            256,
            1,
            0,
            GLES20.GL_RGBA,
            GLES20.GL_UNSIGNED_BYTE,
            buffer,
        )
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
        return texId
    }

    private companion object {
        const val VERTEX_SHADER = """
            attribute vec4 aFramePosition;
            varying vec2 vTexSamplingCoord;
            void main() {
                gl_Position = aFramePosition;
                vTexSamplingCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
            }
        """

        const val FRAGMENT_SHADER = """
            precision mediump float;
            uniform sampler2D uTexSampler;
            uniform sampler2D uLutSampler;
            uniform float uExposure;
            uniform float uContrast;
            uniform float uSaturation;
            uniform float uLutIntensity;
            varying vec2 vTexSamplingCoord;

            void main() {
                vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
                vec3 rgb = src.rgb * uExposure;
                rgb = (rgb - 0.5) * uContrast + 0.5;
                float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
                rgb = mix(vec3(luma), rgb, uSaturation);
                rgb = clamp(rgb, 0.0, 1.0);

                vec3 graded;
                graded.r = texture2D(uLutSampler, vec2(rgb.r, 0.5)).r;
                graded.g = texture2D(uLutSampler, vec2(rgb.g, 0.5)).g;
                graded.b = texture2D(uLutSampler, vec2(rgb.b, 0.5)).b;

                vec3 finalRgb = mix(rgb, graded, uLutIntensity);
                gl_FragColor = vec4(finalRgb, src.a);
            }
        """
    }
}
