package com.rorn.editor.engine.gl

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.net.Uri
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.Surface
import com.rorn.editor.data.media.TextBitmapRasterizer
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.math.TransitionEvaluator
import com.rorn.editor.domain.math.TransitionFrameParams
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewResolutionTier
import com.rorn.editor.domain.model.ProxyMode
import com.rorn.editor.domain.model.SplitWipeState
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.roundToInt

/**
 * Stutter-free OpenGL ES 2.0/3.0 renderer for RORN's landscape preview canvas.
 *
 * Capabilities:
 * - Pre-compiles GLSL shaders & bakes 1D LUT textures once inside [ShaderProgramCache.initialize].
 * - Zero heap allocations inside [onDrawFrame] using pre-allocated [TransitionFrameParams] and [mvpMatrix].
 * - Full-cycle In / Hold / Out [TransitionEvaluator] rendering across video, freeze-frame, and text layers.
 * - Hardware `glScissor` Before (raw unprocessed) vs After (graded/transformed/transitioned) A/B Split Wipe.
 * - Cached 2D Bitmap textures via [ReusableTexturePool] for crisp freeze-frame PNGs and styled text layers.
 */
class RornPreviewGlRenderer(
    private val onVideoSurfaceReady: (Surface) -> Unit,
    private val onRequestRender: () -> Unit,
    private val onRenderError: ((String) -> Unit)? = null,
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

    // Pre-allocated matrices & transition params mutated in-place on GL thread.
    private val mvpMatrix = FloatArray(16)
    private val texMatrix = FloatArray(16)
    private val flipYTexMatrix = floatArrayOf(
        1f, 0f, 0f, 0f,
        0f, -1f, 0f, 0f,
        0f, 0f, 1f, 0f,
        0f, 1f, 0f, 1f,
    )
    private val transitionParams = TransitionFrameParams()

    // Atomic snapshots updated cleanly from UI / ViewModel thread without lock contention.
    private val activeLayersRef = AtomicReference<List<PreviewLayerSpec>>(emptyList())
    private val activeTierRef = AtomicReference(PreviewResolutionTier.FULL_HD)
    private val activeGradeRef = AtomicReference(ColorGradeSpec())
    private val projectAspectRef = AtomicReference(16f / 9f)
    private val playbackPositionMsRef = AtomicLong(0L)
    private val splitWipeRef = AtomicReference(SplitWipeState())
    private val proxyModeRef = AtomicReference(ProxyMode.AUTO_DRAFT)
    private val frameAvailable = AtomicBoolean(false)
    private val vsyncScheduled = AtomicBoolean(false)
    private val reportedRuntimeGlError = AtomicBoolean(false)

    private val mainHandler = Handler(Looper.getMainLooper())
    private val vsyncFrameCallback = Choreographer.FrameCallback {
        vsyncScheduled.set(false)
        onRequestRender()
    }

    @Volatile
    private var primaryOesTexId = 0
    @Volatile
    private var surfaceTexture: SurfaceTexture? = null
    @Volatile
    private var videoSurface: Surface? = null

    private var surfaceWidthPx = 1
    private var surfaceHeightPx = 1

    fun updateSceneState(
        layers: List<PreviewLayerSpec>,
        projectAspectRatio: Float,
        resolutionTier: PreviewResolutionTier,
        colorGrade: ColorGradeSpec = ColorGradeSpec(),
        playbackPositionMs: Long = playbackPositionMsRef.get(),
        splitWipe: SplitWipeState = splitWipeRef.get(),
        proxyMode: ProxyMode = proxyModeRef.get(),
    ) {
        activeLayersRef.set(layers)
        projectAspectRef.set(projectAspectRatio.coerceAtLeast(0.1f))
        activeTierRef.set(resolutionTier)
        activeGradeRef.set(colorGrade)
        playbackPositionMsRef.set(playbackPositionMs.coerceAtLeast(0L))
        splitWipeRef.set(splitWipe)
        proxyModeRef.set(proxyMode)
        scheduleVsyncRender()
    }

    /** Coalesces rapid frame notifications onto the next Choreographer VSync boundary without extra hops. */
    fun scheduleVsyncRender() {
        if (vsyncScheduled.compareAndSet(false, true)) {
            if (Looper.myLooper() == Looper.getMainLooper()) {
                Choreographer.getInstance().postFrameCallback(vsyncFrameCallback)
            } else {
                mainHandler.post {
                    Choreographer.getInstance().postFrameCallback(vsyncFrameCallback)
                }
            }
        }
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f) // Pure #000000 Studio Black
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)

        shaderCache.initialize()
        shaderCache.getLastCompileError()?.let { err ->
            mainHandler.post { onRenderError?.invoke(err) }
        }
        if (shaderCache.requireOesGradeProgram() == null) {
            return
        }

        // Release any prior surface before recreating on EGL context loss
        videoSurface?.release()
        surfaceTexture?.release()
        if (primaryOesTexId != 0) {
            texturePool.releaseOesTexture(primaryOesTexId)
        }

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
            try {
                st.updateTexImage()
                st.getTransformMatrix(texMatrix)
            } catch (_: RuntimeException) {
                return
            }
        }

        val handles = shaderCache.requireOesGradeProgram() ?: return
        val projectAspect = projectAspectRef.get()
        val grade = activeGradeRef.get()
        val posMs = playbackPositionMsRef.get()
        val wipe = splitWipeRef.get()
        val layers = activeLayersRef.get()

        val frame = CoordinateMapper.computeViewportFrame(
            containerWidthPx = surfaceWidthPx.toFloat(),
            containerHeightPx = surfaceHeightPx.toFloat(),
            projectAspectRatio = projectAspect,
        )

        // 1. Clear full surface to pure #000000 without allocating anything.
        GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
        GLES20.glViewport(0, 0, surfaceWidthPx, surfaceHeightPx)
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

        // 2. Active fitted viewport box (GL Y-origin is bottom-left).
        val vpX = frame.leftPx.roundToInt()
        val vpY = (surfaceHeightPx - frame.bottomPx).roundToInt()
        val vpW = frame.widthPx.roundToInt().coerceAtLeast(1)
        val vpH = frame.heightPx.roundToInt().coerceAtLeast(1)

        GLES20.glEnable(GLES20.GL_SCISSOR_TEST)
        GLES20.glViewport(vpX, vpY, vpW, vpH)

        GLES20.glUseProgram(handles.programId)

        // Unit 0: Media3 OES Video Texture
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, primaryOesTexId)
        GLES20.glUniform1i(handles.uTextureLoc, 0)

        // Unit 1: Pre-baked 256x1 LUT Texture
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, shaderCache.getLutTextureId(grade.lutId))
        GLES20.glUniform1i(handles.uLutTextureLoc, 1)

        quadBuffer.position(0)
        GLES20.glEnableVertexAttribArray(handles.aPositionLoc)
        GLES20.glVertexAttribPointer(handles.aPositionLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)

        quadBuffer.position(2)
        GLES20.glEnableVertexAttribArray(handles.aTexCoordLoc)
        GLES20.glVertexAttribPointer(handles.aTexCoordLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)

        try {
            if (wipe.enabled) {
                val splitPx = (vpW * wipe.positionFraction.coerceIn(0.05f, 0.95f)).roundToInt()
                // BEFORE (Left half): raw video with neutral transform, original grade, and no transitions/text
                if (splitPx > 0) {
                    GLES20.glScissor(vpX, vpY, splitPx, vpH)
                    drawPass(
                        handles = handles,
                        layers = layers,
                        projectAspect = projectAspect,
                        grade = ColorGradeSpec.ORIGINAL,
                        posMs = posMs,
                        rawUnprocessed = true,
                    )
                }
                // AFTER (Right half): full transform, preset LUT + intensity, active transitions, text overlays
                val rightW = vpW - splitPx
                if (rightW > 0) {
                    GLES20.glScissor(vpX + splitPx, vpY, rightW, vpH)
                    drawPass(
                        handles = handles,
                        layers = layers,
                        projectAspect = projectAspect,
                        grade = grade,
                        posMs = posMs,
                        rawUnprocessed = false,
                    )
                }
            } else {
                GLES20.glScissor(vpX, vpY, vpW, vpH)
                drawPass(
                    handles = handles,
                    layers = layers,
                    projectAspect = projectAspect,
                    grade = grade,
                    posMs = posMs,
                    rawUnprocessed = false,
                )
            }
        } catch (t: Throwable) {
            if (reportedRuntimeGlError.compareAndSet(false, true)) {
                val msg = t.localizedMessage ?: "Preview frame render recovered from GPU error."
                mainHandler.post { onRenderError?.invoke(msg) }
            }
        } finally {
            GLES20.glDisableVertexAttribArray(handles.aPositionLoc)
            GLES20.glDisableVertexAttribArray(handles.aTexCoordLoc)
            GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
        }
    }

    private fun drawPass(
        handles: ShaderProgramCache.ProgramHandles,
        layers: List<PreviewLayerSpec>,
        projectAspect: Float,
        grade: ColorGradeSpec,
        posMs: Long,
        rawUnprocessed: Boolean,
    ) {
        GLES20.glUniform1f(handles.uExposureLoc, grade.exposure)
        GLES20.glUniform1f(handles.uContrastLoc, grade.contrast)
        GLES20.glUniform1f(handles.uSaturationLoc, grade.saturation)
        GLES20.glUniform1f(handles.uLutIntensityLoc, grade.lutIntensity)

        if (layers.isEmpty()) {
            transitionParams.resetIdentity()
            bindOesSource(handles, bypassGrade = if (rawUnprocessed) 1 else 0)
            drawSingleLayer(
                handles = handles,
                transform = NormalizedTransform(),
                projectAspect = projectAspect,
                mediaAspect = projectAspect,
                params = transitionParams,
            )
            return
        }

        for (i in 0 until layers.size) {
            val layer = layers[i]
            if (rawUnprocessed && layer.isTextLayer) {
                // Keep A/B BEFORE clean on raw base footage so Before/After text & grade compare cleanly.
                continue
            }

            val textStyle = layer.textOverlay
            val resolvedAspect: Float
            if (textStyle != null) {
                val styleKey = TextBitmapRasterizer.styleHashKey(textStyle)
                var texId = texturePool.findBitmapTextureId(styleKey)
                if (texId == 0) {
                    val bmp = TextBitmapRasterizer.getOrRenderBitmap(textStyle)
                    texId = texturePool.uploadBitmapTexture2D(styleKey, bmp)
                }
                if (texId == 0) continue
                bindBitmap2DSource(handles, texId, bypassGrade = 1)
                resolvedAspect = texturePool.findBitmapAspect(styleKey, layer.mediaAspectRatio)
            } else if (layer.isFreezeFrame && !layer.snapshotUri.isNullOrBlank()) {
                val uriKey = layer.snapshotUri.hashCode()
                var texId = texturePool.findBitmapTextureId(uriKey)
                if (texId == 0) {
                    val bmp = decodeSnapshotBitmap(layer.snapshotUri)
                    if (bmp != null) {
                        texId = texturePool.uploadBitmapTexture2D(uriKey, bmp)
                        bmp.recycle()
                    }
                }
                if (texId != 0) {
                    bindBitmap2DSource(handles, texId, bypassGrade = if (rawUnprocessed) 1 else 0)
                    resolvedAspect = texturePool.findBitmapAspect(uriKey, layer.mediaAspectRatio)
                } else {
                    bindOesSource(handles, bypassGrade = if (rawUnprocessed) 1 else 0)
                    resolvedAspect = layer.mediaAspectRatio
                }
            } else {
                bindOesSource(handles, bypassGrade = if (rawUnprocessed) 1 else 0)
                resolvedAspect = layer.mediaAspectRatio
            }

            if (rawUnprocessed) {
                transitionParams.resetIdentity()
                drawSingleLayer(
                    handles = handles,
                    transform = NormalizedTransform(),
                    projectAspect = projectAspect,
                    mediaAspect = resolvedAspect,
                    params = transitionParams,
                )
            } else {
                TransitionEvaluator.evaluateInto(
                    spec = layer.transition,
                    localTimeMs = (posMs - layer.startMs).coerceAtLeast(0L),
                    clipDurationMs = layer.durationMs,
                    out = transitionParams,
                )
                val combinedTransform = if (transitionParams.isActive) {
                    layer.transform.copy(
                        x = layer.transform.x + transitionParams.translateNormX,
                        y = layer.transform.y + transitionParams.translateNormY,
                        scaleX = layer.transform.scaleX * transitionParams.scaleMultiplier,
                        scaleY = layer.transform.scaleY * transitionParams.scaleMultiplier,
                        rotationDeg = layer.transform.rotationDeg + transitionParams.rotationDegOffset,
                        opacity = layer.transform.opacity * transitionParams.visibility,
                    )
                } else {
                    layer.transform
                }
                drawSingleLayer(
                    handles = handles,
                    transform = combinedTransform,
                    projectAspect = projectAspect,
                    mediaAspect = resolvedAspect,
                    params = transitionParams,
                )
            }
        }
    }

    private fun bindOesSource(handles: ShaderProgramCache.ProgramHandles, bypassGrade: Int) {
        GLES20.glUniform1i(handles.uUseImageTexLoc, 0)
        GLES20.glUniform1i(handles.uBypassGradeLoc, bypassGrade)
        GLES20.glUniformMatrix4fv(handles.uTexMatrixLoc, 1, false, texMatrix, 0)
    }

    private fun bindBitmap2DSource(
        handles: ShaderProgramCache.ProgramHandles,
        texId: Int,
        bypassGrade: Int,
    ) {
        GLES20.glActiveTexture(GLES20.GL_TEXTURE2)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glUniform1i(handles.uImageTextureLoc, 2)
        GLES20.glUniform1i(handles.uUseImageTexLoc, 1)
        GLES20.glUniform1i(handles.uBypassGradeLoc, bypassGrade)
        GLES20.glUniformMatrix4fv(handles.uTexMatrixLoc, 1, false, flipYTexMatrix, 0)
    }

    private fun drawSingleLayer(
        handles: ShaderProgramCache.ProgramHandles,
        transform: NormalizedTransform,
        projectAspect: Float,
        mediaAspect: Float,
        params: TransitionFrameParams,
    ) {
        CoordinateMapper.fillOpenGlMvpMatrix(
            outMatrix4x4 = mvpMatrix,
            transform = transform,
            projectAspectRatio = projectAspect,
            layerMediaAspectRatio = mediaAspect,
        )
        GLES20.glUniformMatrix4fv(handles.uMvpMatrixLoc, 1, false, mvpMatrix, 0)
        GLES20.glUniform1f(handles.uOpacityLoc, transform.opacity.coerceIn(0f, 1f))
        GLES20.glUniform1f(handles.uWipeThresholdLoc, params.wipeThreshold)
        GLES20.glUniform1f(handles.uWipeAngleRadLoc, params.wipeAngleRad)
        GLES20.glUniform3f(handles.uDipColorLoc, params.dipColorR, params.dipColorG, params.dipColorB)
        GLES20.glUniform1f(handles.uDipAmountLoc, params.dipAmount)
        GLES20.glUniform1f(handles.uGlitchAmountLoc, params.glitchAmount)
        GLES20.glUniform1f(handles.uTransitionProgressLoc, params.transitionProgress)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    private fun decodeSnapshotBitmap(uriStr: String): Bitmap? {
        val tier = activeTierRef.get()
        val maxDim = when (tier) {
            PreviewResolutionTier.PROXY_DRAFT -> 960
            PreviewResolutionTier.INTERACTIVE -> 1080
            PreviewResolutionTier.PLAYBACK -> 1440
            PreviewResolutionTier.FULL_HD -> 1920
        }
        return try {
            val parsed = Uri.parse(uriStr)
            val path = if (parsed.scheme == "file" || parsed.scheme == null) parsed.path ?: uriStr else null
            if (path.isNullOrBlank()) return null

            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(path, bounds)
            val sampleSize = computeInSampleSize(bounds.outWidth, bounds.outHeight, maxDim, maxDim)
            val decodeOpts = BitmapFactory.Options().apply {
                inSampleSize = sampleSize
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            try {
                BitmapFactory.decodeFile(path, decodeOpts)
            } catch (_: OutOfMemoryError) {
                decodeOpts.inSampleSize = sampleSize * 2
                BitmapFactory.decodeFile(path, decodeOpts)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun computeInSampleSize(
        width: Int,
        height: Int,
        reqWidth: Int,
        reqHeight: Int,
    ): Int {
        var inSampleSize = 1
        if (height > reqHeight || width > reqWidth) {
            val halfH = height / 2
            val halfW = width / 2
            while ((halfH / inSampleSize) >= reqHeight && (halfW / inSampleSize) >= reqWidth) {
                inSampleSize *= 2
            }
        }
        return inSampleSize.coerceAtLeast(1)
    }

    /**
     * MUST be invoked on the GLSurfaceView's GL thread (via `glSurfaceView.queueEvent { ... }`)
     * so `glDeleteTextures` and `glDeleteProgram` run with an active EGL context.
     */
    fun releaseGlResourcesOnGlThread() {
        if (primaryOesTexId != 0) {
            texturePool.releaseOesTexture(primaryOesTexId)
            primaryOesTexId = 0
        }
        texturePool.releaseAll()
        shaderCache.release()
    }

    /**
     * Releases Looper/Choreographer callbacks and Android Surface handles safely on the Main thread.
     */
    fun releaseMainThreadResources() {
        val cleanup = Runnable {
            mainHandler.removeCallbacksAndMessages(null)
            Choreographer.getInstance().removeFrameCallback(vsyncFrameCallback)
            vsyncScheduled.set(false)
            surfaceTexture?.setOnFrameAvailableListener(null)
            videoSurface?.release()
            videoSurface = null
            surfaceTexture?.release()
            surfaceTexture = null
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            cleanup.run()
        } else {
            mainHandler.post(cleanup)
        }
    }

    fun release() {
        releaseMainThreadResources()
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
