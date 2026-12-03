package com.rorn.editor.engine.gl

import android.opengl.GLES20
import com.rorn.editor.domain.model.StudioLutCurve
import java.nio.ByteBuffer
import java.nio.ByteOrder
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
        val uImageTextureLoc: Int,
        val uLutTextureLoc: Int,
        val uUseImageTexLoc: Int,
        val uBypassGradeLoc: Int,
        val uOpacityLoc: Int,
        val uExposureLoc: Int,
        val uContrastLoc: Int,
        val uSaturationLoc: Int,
        val uLutIntensityLoc: Int,
        val uWipeThresholdLoc: Int,
        val uWipeAngleRadLoc: Int,
        val uDipColorLoc: Int,
        val uDipAmountLoc: Int,
        val uGlitchAmountLoc: Int,
        val uTransitionProgressLoc: Int,
    )

    private var oesGradeProgram: ProgramHandles? = null
    private val bakedLutTextures = HashMap<String, Int>(16)
    @Volatile
    private var lastCompileError: String? = null

    // Scratch array reused solely during initialization / release
    private val singleTexScratch = IntArray(1)

    fun initialize() {
        release()
        lastCompileError = null

        var programId = compileAndLink(VERTEX_SHADER, FRAGMENT_OES_GRADE_SHADER)
        if (programId == 0) {
            val primaryError = lastCompileError ?: "Primary color/LUT shader failed to compile."
            programId = compileAndLink(VERTEX_SHADER, FRAGMENT_OES_FALLBACK_SHADER)
            if (programId == 0) {
                lastCompileError = "OpenGL preview shader unavailable on this GPU ($primaryError)."
                return
            }
            lastCompileError = "GPU fallback preview active (LUT/FX simplified for stability)."
        }

        oesGradeProgram = ProgramHandles(
            programId = programId,
            aPositionLoc = GLES20.glGetAttribLocation(programId, "aPosition"),
            aTexCoordLoc = GLES20.glGetAttribLocation(programId, "aTexCoord"),
            uMvpMatrixLoc = GLES20.glGetUniformLocation(programId, "uMvpMatrix"),
            uTexMatrixLoc = GLES20.glGetUniformLocation(programId, "uTexMatrix"),
            uTextureLoc = GLES20.glGetUniformLocation(programId, "uTexture"),
            uImageTextureLoc = GLES20.glGetUniformLocation(programId, "uImageTexture"),
            uLutTextureLoc = GLES20.glGetUniformLocation(programId, "uLutTexture"),
            uUseImageTexLoc = GLES20.glGetUniformLocation(programId, "uUseImageTex"),
            uBypassGradeLoc = GLES20.glGetUniformLocation(programId, "uBypassGrade"),
            uOpacityLoc = GLES20.glGetUniformLocation(programId, "uOpacity"),
            uExposureLoc = GLES20.glGetUniformLocation(programId, "uExposure"),
            uContrastLoc = GLES20.glGetUniformLocation(programId, "uContrast"),
            uSaturationLoc = GLES20.glGetUniformLocation(programId, "uSaturation"),
            uLutIntensityLoc = GLES20.glGetUniformLocation(programId, "uLutIntensity"),
            uWipeThresholdLoc = GLES20.glGetUniformLocation(programId, "uWipeThreshold"),
            uWipeAngleRadLoc = GLES20.glGetUniformLocation(programId, "uWipeAngleRad"),
            uDipColorLoc = GLES20.glGetUniformLocation(programId, "uDipColor"),
            uDipAmountLoc = GLES20.glGetUniformLocation(programId, "uDipAmount"),
            uGlitchAmountLoc = GLES20.glGetUniformLocation(programId, "uGlitchAmount"),
            uTransitionProgressLoc = GLES20.glGetUniformLocation(programId, "uTransitionProgress"),
        )

        // Pre-bake studio LUT textures once off the draw loop
        val lutBuffer = ByteBuffer.allocateDirect(256 * 4).order(ByteOrder.nativeOrder())
        for (lutId in StudioLutCurve.ALL_LUT_IDS) {
            prebakeLut(lutId = lutId, buffer = lutBuffer)
        }
    }

    fun requireOesGradeProgram(): ProgramHandles? = oesGradeProgram

    fun getLastCompileError(): String? = lastCompileError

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

    private fun prebakeLut(
        lutId: String,
        buffer: ByteBuffer,
    ) {
        buffer.clear()
        for (i in 0 until 256) {
            val t = i / 255f
            val (r, g, b) = StudioLutCurve.computeRgb(lutId, t)
            buffer.put((r * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((g * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put((b * 255f).roundToInt().coerceIn(0, 255).toByte())
            buffer.put(255.toByte())
        }
        buffer.flip()

        GLES20.glGenTextures(1, singleTexScratch, 0)
        val texId = singleTexScratch[0]
        if (texId == 0) return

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
        if (GLES20.glGetError() != GLES20.GL_NO_ERROR) {
            singleTexScratch[0] = texId
            GLES20.glDeleteTextures(1, singleTexScratch, 0)
            return
        }
        bakedLutTextures[lutId] = texId
    }

    private fun compileAndLink(vsSrc: String, fsSrc: String): Int {
        val vs = compileShader(GLES20.GL_VERTEX_SHADER, vsSrc)
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fsSrc)
        if (vs == 0 || fs == 0) {
            if (vs != 0) GLES20.glDeleteShader(vs)
            if (fs != 0) GLES20.glDeleteShader(fs)
            return 0
        }
        val program = GLES20.glCreateProgram()
        if (program == 0) {
            GLES20.glDeleteShader(vs)
            GLES20.glDeleteShader(fs)
            return 0
        }
        GLES20.glAttachShader(program, vs)
        GLES20.glAttachShader(program, fs)
        GLES20.glLinkProgram(program)
        val linkStatus = IntArray(1)
        GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linkStatus, 0)
        GLES20.glDeleteShader(vs)
        GLES20.glDeleteShader(fs)
        if (linkStatus[0] == 0) {
            lastCompileError = GLES20.glGetProgramInfoLog(program).takeIf { it.isNotBlank() }
                ?: "GL program link failed."
            GLES20.glDeleteProgram(program)
            return 0
        }
        return program
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        if (shader == 0) return 0
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        val compiled = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0)
        if (compiled[0] == 0) {
            lastCompileError = GLES20.glGetShaderInfoLog(shader).takeIf { it.isNotBlank() }
                ?: "Shader compilation error (type $type)."
            GLES20.glDeleteShader(shader)
            return 0
        }
        return shader
    }

    private companion object {

        const val VERTEX_SHADER = """
            uniform mat4 uMvpMatrix;
            uniform mat4 uTexMatrix;
            attribute vec2 aPosition;
            attribute vec2 aTexCoord;
            varying vec2 vTexCoord;
            varying vec2 vRawTexCoord;
            void main() {
                gl_Position = uMvpMatrix * vec4(aPosition, 0.0, 1.0);
                vTexCoord = (uTexMatrix * vec4(aTexCoord, 0.0, 1.0)).xy;
                vRawTexCoord = aTexCoord;
            }
        """

        const val FRAGMENT_OES_GRADE_SHADER = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES uTexture;
            uniform sampler2D uImageTexture;
            uniform sampler2D uLutTexture;
            uniform int uUseImageTex;
            uniform int uBypassGrade;
            uniform float uOpacity;
            uniform float uExposure;
            uniform float uContrast;
            uniform float uSaturation;
            uniform float uLutIntensity;
            uniform float uWipeThreshold;
            uniform float uWipeAngleRad;
            uniform vec3 uDipColor;
            uniform float uDipAmount;
            uniform float uGlitchAmount;
            uniform float uTransitionProgress;
            varying vec2 vTexCoord;
            varying vec2 vRawTexCoord;

            vec4 sampleSource(vec2 uv) {
                if (uUseImageTex == 1) {
                    return texture2D(uImageTexture, uv);
                }
                return texture2D(uTexture, uv);
            }

            void main() {
                vec2 uv = vTexCoord;
                vec4 src;
                if (uGlitchAmount > 0.001) {
                    float band = floor(vRawTexCoord.y * 18.0);
                    float stepTime = floor(uTransitionProgress * 24.0);
                    float noise = fract(sin(band * 78.233 + stepTime * 19.13) * 43758.5453) - 0.5;
                    float shift = noise * 0.09 * uGlitchAmount;
                    float r = sampleSource(clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
                    vec4 center = sampleSource(clamp(uv + vec2(shift * 0.35, 0.0), 0.0, 1.0));
                    float b = sampleSource(clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;
                    src = vec4(r, center.g, b, center.a);
                } else {
                    src = sampleSource(uv);
                }

                vec3 finalRgb;
                if (uBypassGrade == 1) {
                    finalRgb = src.rgb;
                } else {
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

                    finalRgb = mix(rgb, graded, uLutIntensity);
                }

                if (uDipAmount > 0.001) {
                    finalRgb = mix(finalRgb, uDipColor, clamp(uDipAmount, 0.0, 1.0));
                }

                float wipeAlpha = 1.0;
                if (uWipeThreshold < 0.999) {
                    vec2 dir = vec2(cos(uWipeAngleRad), sin(uWipeAngleRad));
                    float proj = dot(vRawTexCoord - vec2(0.5), dir) / (abs(dir.x) + abs(dir.y) + 0.0001) + 0.5;
                    wipeAlpha = smoothstep(uWipeThreshold + 0.015, uWipeThreshold - 0.015, proj);
                }

                gl_FragColor = vec4(finalRgb, src.a * uOpacity * wipeAlpha);
            }
        """

        // Safe minimal passthrough shader if complex LUT shader fails to compile on legacy GPUs
        const val FRAGMENT_OES_FALLBACK_SHADER = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES uTexture;
            uniform sampler2D uImageTexture;
            uniform int uUseImageTex;
            uniform float uOpacity;
            varying vec2 vTexCoord;

            void main() {
                vec4 src = (uUseImageTex == 1)
                    ? texture2D(uImageTexture, vTexCoord)
                    : texture2D(uTexture, vTexCoord);
                gl_FragColor = vec4(src.rgb, src.a * uOpacity);
            }
        """
    }
}
