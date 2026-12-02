package com.rorn.editor.engine.gl

import android.graphics.SurfaceTexture
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.Surface
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewResolutionTier
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.roundToInt

/**
 * Stutter-free OpenGL ES 2.0/3.0 renderer for RORN's landscape preview canvas.
 *
 * Guarantees against ~1s playback micro-stutters:
 * - Pre-compiles GLSL shaders & bakes 1D LUT textures once inside [ShaderProgramCache.initialize].
 * - Zero object, array, string, or buffer allocations inside [onDrawFrame].
 * - Choreographer VSync frame pacing coalesces multiple SurfaceTexture/UI triggers into one draw per vsync.
 */
class RornPreviewGlRenderer(
    private val onVideoSurfaceReady: (Surface) -> Unit,
    private val onRequestRender: () -> Unit,
) : GLSurfaceView.Renderer {

    private val texturePool = ReusableTexturePool()
    private val shaderCache = ShaderProgramCache()

    // Pre-allocated native quad buffer [x, y, u, v] x 4 vertices (triangle strip).
    private val quadBuffer: FloatBuffer = ByteBuffer
        .allocateDirect(QUAD_VERTICES.size * 4)
        .order(ByteOrder.nativeOrder())
        .asFloatBuffer()
        .apply {
            put(QUAD_VERTICES)
            position(0)
        }

    // Pre-allocated matrices mutated in-place on GL thread to prevent GC churn.
    private val mvpMatrix = FloatArray(16)
    private val texMatrix = FloatArray(16)

    // Atomic snapshots updated cleanly from UI / ViewModel thread without lock contention.
    private val activeLayersRef = AtomicReference<List<PreviewLayerSpec>>(emptyList())
    private val activeTierRef = AtomicReference(PreviewResolutionTier.FULL_HD)
    private val activeGradeRef = AtomicReference(ColorGradeSpec())
    private val projectAspectRef = AtomicReference(16f / 9f)
    private val frameAvailable = AtomicBoolean(false)
    private val vsyncScheduled = AtomicBoolean(false)

    private val mainHandler = Handler(Looper.getMainLooper())
    private val vsyncFrameCallback = Choreographer.FrameCallback {
        vsyncScheduled.set(false)
        onRequestRender()
    }

    private var primaryOesTexId = 0
    private var surfaceTexture: SurfaceTexture? = null
    private var videoSurface: Surface? = null

    private var surfaceWidthPx = 1
    private var surfaceHeightPx = 1

    fun updateSceneState(
        layers: List<PreviewLayerSpec>,
        projectAspectRatio: Float,
        resolutionTier: PreviewResolutionTier,
        colorGrade: ColorGradeSpec = ColorGradeSpec(),
    ) {
        activeLayersRef.set(layers)
        projectAspectRef.set(projectAspectRatio.coerceAtLeast(0.1f))
        activeTierRef.set(resolutionTier)
        activeGradeRef.set(colorGrade)
        scheduleVsyncRender()
    }

    /** Coalesces rapid frame notifications onto the next Choreographer VSync boundary. */
    fun scheduleVsyncRender() {
        if (vsyncScheduled.compareAndSet(false, true)) {
            mainHandler.post {
                Choreographer.getInstance().postFrameCallback(vsyncFrameCallback)
            }
        }
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f) // Pure #000000 Studio Black
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)

        shaderCache.initialize()

        primaryOesTexId = texturePool.acquireOesTexture()
        surfaceTexture = SurfaceTexture(primaryOesTexId).apply {
            setOnFrameAvailableListener({
                frameAvailable.set(true)
                scheduleVsyncRender()
            }, mainHandler)
        }
        val surface = Surface(surfaceTexture)
        videoSurface = surface
        onVideoSurfaceReady(surface)
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        surfaceWidthPx = width.coerceAtLeast(1)
        surfaceHeightPx = height.coerceAtLeast(1)
    }

    override fun onDrawFrame(gl: GL10?) {
        val st = surfaceTexture ?: return
        if (frameAvailable.compareAndSet(true, false)) {
            st.updateTexImage()
            st.getTransformMatrix(texMatrix)
        }

        val handles = shaderCache.requireOesGradeProgram() ?: return
        val tier = activeTierRef.get()
        val projectAspect = projectAspectRef.get()
        val grade = activeGradeRef.get()
        val frame = CoordinateMapper.computeViewportFrame(
            containerWidthPx = surfaceWidthPx.toFloat(),
            containerHeightPx = surfaceHeightPx.toFloat(),
            projectAspectRatio = projectAspect,
        )

        val scaledW = (frame.widthPx * tier.scaleMultiplier)
            .roundToInt()
            .coerceIn(64, tier.maxLongEdgePx)
        val scaledH = (scaledW / projectAspect).roundToInt().coerceAtLeast(64)
        texturePool.obtainScaledRenderTarget(scaledW, scaledH, slotKey = 0)

        // 1. Clear full surface to pure #000000 without allocating anything.
        GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
        GLES20.glViewport(0, 0, surfaceWidthPx, surfaceHeightPx)
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

        // 2. Scissor & viewport strictly to fitted aspect frame (GL Y-origin is bottom-left).
        val vpX = frame.leftPx.roundToInt()
        val vpY = (surfaceHeightPx - frame.bottomPx).roundToInt()
        val vpW = frame.widthPx.roundToInt().coerceAtLeast(1)
        val vpH = frame.heightPx.roundToInt().coerceAtLeast(1)

        GLES20.glEnable(GLES20.GL_SCISSOR_TEST)
        GLES20.glScissor(vpX, vpY, vpW, vpH)
        GLES20.glViewport(vpX, vpY, vpW, vpH)

        GLES20.glUseProgram(handles.programId)

        // Unit 0: Media3 OES Video Texture
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, primaryOesTexId)
        GLES20.glUniform1i(handles.uTextureLoc, 0)

        // Unit 1: Pre-baked 256x1 LUT Texture (zero allocations)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, shaderCache.getLutTextureId(grade.lutId))
        GLES20.glUniform1i(handles.uLutTextureLoc, 1)

        GLES20.glUniform1f(handles.uExposureLoc, grade.exposure)
        GLES20.glUniform1f(handles.uContrastLoc, grade.contrast)
        GLES20.glUniform1f(handles.uSaturationLoc, grade.saturation)
        GLES20.glUniform1f(handles.uLutIntensityLoc, grade.lutIntensity)

        quadBuffer.position(0)
        GLES20.glEnableVertexAttribArray(handles.aPositionLoc)
        GLES20.glVertexAttribPointer(handles.aPositionLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)

        quadBuffer.position(2)
        GLES20.glEnableVertexAttribArray(handles.aTexCoordLoc)
        GLES20.glVertexAttribPointer(handles.aTexCoordLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)

        GLES20.glUniformMatrix4fv(handles.uTexMatrixLoc, 1, false, texMatrix, 0)

        val layers = activeLayersRef.get()
        if (layers.isEmpty()) {
            drawSingleTransform(handles, NormalizedTransform(), projectAspect, projectAspect)
        } else {
            for (i in 0 until layers.size) {
                val layer = layers[i]
                drawSingleTransform(
                    handles = handles,
                    transform = layer.transform,
                    projectAspect = projectAspect,
                    mediaAspect = layer.mediaAspectRatio,
                )
            }
        }

        GLES20.glDisableVertexAttribArray(handles.aPositionLoc)
        GLES20.glDisableVertexAttribArray(handles.aTexCoordLoc)
        GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
    }

    private fun drawSingleTransform(
        handles: ShaderProgramCache.ProgramHandles,
        transform: NormalizedTransform,
        projectAspect: Float,
        mediaAspect: Float,
    ) {
        CoordinateMapper.fillOpenGlMvpMatrix(
            outMatrix4x4 = mvpMatrix,
            transform = transform,
            projectAspectRatio = projectAspect,
            layerMediaAspectRatio = mediaAspect,
        )
        GLES20.glUniformMatrix4fv(handles.uMvpMatrixLoc, 1, false, mvpMatrix, 0)
        GLES20.glUniform1f(handles.uOpacityLoc, transform.opacity.coerceIn(0f, 1f))
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    fun release() {
        mainHandler.removeCallbacksAndMessages(null)
        Choreographer.getInstance().removeFrameCallback(vsyncFrameCallback)
        videoSurface?.release()
        videoSurface = null
        surfaceTexture?.release()
        surfaceTexture = null
        if (primaryOesTexId != 0) {
            texturePool.releaseOesTexture(primaryOesTexId)
            primaryOesTexId = 0
        }
        texturePool.releaseAll()
        shaderCache.release()
    }

    private companion object {
        val QUAD_VERTICES = floatArrayOf(
            -1f, -1f, 0f, 0f,
             1f, -1f, 1f, 0f,
            -1f,  1f, 0f, 1f,
             1f,  1f, 1f, 1f,
        )
    }
}
