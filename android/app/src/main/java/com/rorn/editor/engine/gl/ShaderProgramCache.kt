package com.rorn.editor.engine.gl

import android.opengl.GLES20
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Pre-compiles and caches OpenGL ES shader programs, uniform/attribute handles,
 * and baked 256x1 RGBA LUT textures during [initialize] (`onSurfaceCreated`) so
 * [RornPreviewGlRenderer.onDrawFrame] executes zero shader compilations, zero uniform
 * lookups, and zero byte-buffer allocations during real-time playback.
 */
class ShaderProgramCache {

    data class ProgramHandles(
        val programId: Int,
        val aPositionLoc: Int,
        val aTexCoordLoc: Int,
        val uMvpMatrixLoc: Int,
        val uTexMatrixLoc: Int,
        val uTextureLoc: Int,
        val uLutTextureLoc: Int,
        val uOpacityLoc: Int,
        val uExposureLoc: Int,
        val uContrastLoc: Int,
        val uSaturationLoc: Int,
        val uLutIntensityLoc: Int,
    )

    private var oesGradeProgram: ProgramHandles? = null
    private val bakedLutTextures = HashMap<String, Int>(16)

    // Scratch array reused solely during initialization / release
    private val singleTexScratch = IntArray(1)

    fun initialize() {
        release()
        val programId = compileAndLink(VERTEX_SHADER, FRAGMENT_OES_GRADE_SHADER)
        oesGradeProgram = ProgramHandles(
            programId = programId,
            aPositionLoc = GLES20.glGetAttribLocation(programId, "aPosition"),
            aTexCoordLoc = GLES20.glGetAttribLocation(programId, "aTexCoord"),
            uMvpMatrixLoc = GLES20.glGetUniformLocation(programId, "uMvpMatrix"),
            uTexMatrixLoc = GLES20.glGetUniformLocation(programId, "uTexMatrix"),
            uTextureLoc = GLES20.glGetUniformLocation(programId, "uTexture"),
            uLutTextureLoc = GLES20.glGetUniformLocation(programId, "uLutTexture"),
            uOpacityLoc = GLES20.glGetUniformLocation(programId, "uOpacity"),
            uExposureLoc = GLES20.glGetUniformLocation(programId, "uExposure"),
            uContrastLoc = GLES20.glGetUniformLocation(programId, "uContrast"),
            uSaturationLoc = GLES20.glGetUniformLocation(programId, "uSaturation"),
            uLutIntensityLoc = GLES20.glGetUniformLocation(programId, "uLutIntensity"),
        )

        // Pre-bake studio LUT textures once off the draw loop
        val lutBuffer = ByteBuffer.allocateDirect(256 * 4).order(ByteOrder.nativeOrder())
        prebakeLut(lutId = "none", buffer = lutBuffer) { t ->
            Triple(t, t, t)
        }
        prebakeLut(lutId = "rec709", buffer = lutBuffer) { t ->
            val s = t * t * (3f - 2f * t)
            val v = lerp(t, s, 0.22f)
            Triple(v, v, v)
        }
        prebakeLut(lutId = "teal_orange", buffer = lutBuffer) { t ->
            val r = (t + 0.08f * t - 0.04f * (1f - t)).coerceIn(0f, 1f)
            val g = (t + 0.02f * (1f - t)).coerceIn(0f, 1f)
            val b = (t + 0.11f * (1f - t) - 0.08f * t).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "kodak_2383", buffer = lutBuffer) { t ->
            val s = t * t * (3f - 2f * t)
            val base = lerp(t, s, 0.35f)
            val r = (base * 1.04f + 0.015f).coerceIn(0f, 1f)
            val g = (base * 0.99f).coerceIn(0f, 1f)
            val b = (base * 0.93f + 0.02f * (1f - base)).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "fuji_eterna", buffer = lutBuffer) { t ->
            val lifted = (0.045f + t * 0.92f).coerceIn(0f, 1f)
            val r = (lifted * 0.98f).coerceIn(0f, 1f)
            val g = (lifted * 1.02f).coerceIn(0f, 1f)
            val b = (lifted * 1.01f).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "night_steel", buffer = lutBuffer) { t ->
            val gamma = t.pow(1.12f)
            val r = (gamma * 0.88f).coerceIn(0f, 1f)
            val g = (gamma * 0.96f).coerceIn(0f, 1f)
            val b = (gamma * 1.12f + 0.03f * (1f - gamma)).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "cyber_neon", buffer = lutBuffer) { t ->
            val r = (t * 0.92f + 0.08f * t * t).coerceIn(0f, 1f)
            val g = (t * 1.06f + 0.04f * (1f - t)).coerceIn(0f, 1f)
            val b = (t * 1.14f + 0.05f * (1f - t)).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "vintage_sepia", buffer = lutBuffer) { t ->
            val warm = (0.03f + t * 0.94f).coerceIn(0f, 1f)
            val r = (warm * 1.08f + 0.03f).coerceIn(0f, 1f)
            val g = (warm * 0.97f + 0.01f).coerceIn(0f, 1f)
            val b = (warm * 0.80f).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
        prebakeLut(lutId = "vintage_16mm", buffer = lutBuffer) { t ->
            val matte = (0.07f + t * 0.86f).coerceIn(0f, 1f)
            val r = (matte * 1.02f).coerceIn(0f, 1f)
            val g = (matte * 0.99f + 0.01f * (1f - t)).coerceIn(0f, 1f)
            val b = (matte * 1.04f + 0.02f * (1f - t)).coerceIn(0f, 1f)
            Triple(r, g, b)
        }
    }

    fun requireOesGradeProgram(): ProgramHandles? = oesGradeProgram

    fun getLutTextureId(lutId: String): Int {
        return bakedLutTextures[lutId] ?: bakedLutTextures["none"] ?: 0
    }

    fun release() {
        oesGradeProgram?.let { handle ->
            if (handle.programId != 0) {
                GLES20.glDeleteProgram(handle.programId)
            }
        }
        oesGradeProgram = null

        if (bakedLutTextures.isNotEmpty()) {
            val ids = bakedLutTextures.values.toIntArray()
            GLES20.glDeleteTextures(ids.size, ids, 0)
            bakedLutTextures.clear()
        }
    }

    private inline fun prebakeLut(
        lutId: String,
        buffer: ByteBuffer,
        curve: (Float) -> Triple<Float, Float, Float>,
    ) {
        buffer.clear()
        for (i in 0 until 256) {
            val t = i / 255f
            val (r, g, b) = curve(t)
            buffer.put((r * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((g * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((b * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put(255.toByte())
        }
        buffer.flip()

        GLES20.glGenTextures(1, singleTexScratch, 0)
        val texId = singleTexScratch[0]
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
        bakedLutTextures[lutId] = texId
    }

    private fun compileAndLink(vsSrc: String, fsSrc: String): Int {
        val vs = compileShader(GLES20.GL_VERTEX_SHADER, vsSrc)
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fsSrc)
        val program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, vs)
        GLES20.glAttachShader(program, fs)
        GLES20.glLinkProgram(program)
        GLES20.glDeleteShader(vs)
        GLES20.glDeleteShader(fs)
        return program
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        return shader
    }

    private companion object {
        fun lerp(a: Float, b: Float, t: Float): Float = a + (b - a) * t

        const val VERTEX_SHADER = """
            uniform mat4 uMvpMatrix;
            uniform mat4 uTexMatrix;
            attribute vec2 aPosition;
            attribute vec2 aTexCoord;
            varying vec2 vTexCoord;
            void main() {
                gl_Position = uMvpMatrix * vec4(aPosition, 0.0, 1.0);
                vTexCoord = (uTexMatrix * vec4(aTexCoord, 0.0, 1.0)).xy;
            }
        """

        const val FRAGMENT_OES_GRADE_SHADER = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES uTexture;
            uniform sampler2D uLutTexture;
            uniform float uOpacity;
            uniform float uExposure;
            uniform float uContrast;
            uniform float uSaturation;
            uniform float uLutIntensity;
            varying vec2 vTexCoord;

            void main() {
                vec4 src = texture2D(uTexture, vTexCoord);
                vec3 rgb = src.rgb * uExposure;
                rgb = (rgb - 0.5) * uContrast + 0.5;
                float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
                rgb = mix(vec3(luma), rgb, uSaturation);
                rgb = clamp(rgb, 0.0, 1.0);

                // Fast cached 1D-per-channel LUT grade lookup (zero branching, GPU-resident)
                vec3 graded;
                graded.r = texture2D(uLutTexture, vec2(rgb.r, 0.5)).r;
                graded.g = texture2D(uLutTexture, vec2(rgb.g, 0.5)).g;
                graded.b = texture2D(uLutTexture, vec2(rgb.b, 0.5)).b;

                vec3 finalRgb = mix(rgb, graded, uLutIntensity);
                gl_FragColor = vec4(finalRgb, src.a * uOpacity);
            }
        """
    }
}
