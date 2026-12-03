package com.rorn.editor.data.export

import android.content.Context
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.OverlaySettings
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.Presentation
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import com.rorn.editor.R
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.data.media.MediaUriValidator
import com.rorn.editor.data.media.TextBitmapRasterizer
import com.rorn.editor.domain.math.ExportStorageEstimator
import com.rorn.editor.domain.math.TransitionEvaluator
import com.rorn.editor.domain.math.TransitionFrameParams
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.ExportJobState
import com.rorn.editor.domain.model.ExportPresetProfile
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.presentation.i18n.RornLocaleController
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import kotlin.math.roundToInt

/**
 * Offline AndroidX Media3 [Transformer] exporter mapping RORN [ExportPresetProfile]
 * (Fast Draft / Balanced 1080p / High Quality), full-quality original source URIs (never draft proxies),
 * Freeze-Frame PNG segments, Full-Cycle In/Hold/Out transitions, Styled Text Bitmap Overlays,
 * Gap-mode timeline gaps, exact project aspect ratio, and 1D LUT color grading into MP4/HEVC output.
 */
@OptIn(UnstableApi::class)
class Media3TransformerExporter(
    private val context: Context,
) {

    private val _exportState = MutableStateFlow<ExportJobState>(ExportJobState.Idle)
    val exportState: StateFlow<ExportJobState> = _exportState.asStateFlow()

    private val mainHandler = Handler(Looper.getMainLooper())
    private val progressHolder = ProgressHolder()
    private var activeTransformer: Transformer? = null
    private var activeProfile: ExportPresetProfile? = null

    private val progressPoller = object : Runnable {
        override fun run() {
            val transformer = activeTransformer ?: return
            val profile = activeProfile ?: return
            val state = transformer.getProgress(progressHolder)
            if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                _exportState.value = ExportJobState.Exporting(
                    profile = profile,
                    progressPercent = progressHolder.progress.coerceIn(0, 99),
                )
            }
            mainHandler.postDelayed(this, PROGRESS_POLL_INTERVAL_MS)
        }
    }

    fun startExport(
        projectId: String,
        layers: List<PreviewLayerSpec>,
        projectAspectRatio: Float,
        colorGrade: ColorGradeSpec,
        profile: ExportPresetProfile,
        outputFile: File,
    ) {
        cancelExport()

        val primaryLayers = layers
            .filter { !it.isOverlay }
            .sortedBy { it.startMs }
        val textLayers = layers
            .filter { it.isOverlay && it.textOverlay != null }
            .sortedBy { it.zIndex }

        val localizedContext = RornLocaleController.createLocalizedContext(
            context,
            RornCommercialPreferencesStore(context).selectedLanguage.value,
        )

        if (primaryLayers.isEmpty()) {
            _exportState.value = ExportJobState.Failed(
                localizedContext.getString(R.string.export_error_no_clips),
            )
            return
        }

        // Verify all referenced media & freeze-frame URIs are accessible before launching Transformer
        val missingLayer = primaryLayers.firstOrNull { layer ->
            val useFreeze = layer.isFreezeFrame && !layer.snapshotUri.isNullOrBlank()
            val targetUri = if (useFreeze) layer.snapshotUri else layer.mediaUri
            !MediaUriValidator.isUriAccessibleSync(context, targetUri)
        }
        if (missingLayer != null) {
            _exportState.value = ExportJobState.Failed(
                localizedContext.getString(R.string.export_error_missing_media, missingLayer.clipId),
            )
            return
        }

        val targetDir = outputFile.parentFile ?: context.filesDir
        targetDir.mkdirs()

        // Verify device storage space against estimated output size before starting Transformer
        val totalTimelineMs = primaryLayers.maxOf { it.endMs }.coerceAtLeast(1_000L)
        val availableBytes = runCatching { StatFs(targetDir.absolutePath).availableBytes }.getOrDefault(0L)
        val storageCheck = ExportStorageEstimator.evaluate(
            timelineDurationMs = totalTimelineMs,
            profile = profile,
            availableBytes = availableBytes,
        )
        if (!storageCheck.isSufficient) {
            _exportState.value = ExportJobState.InsufficientStorage(
                profile = profile,
                requiredBytes = storageCheck.estimatedRequiredBytes,
                availableBytes = storageCheck.availableBytes,
            )
            return
        }

        if (outputFile.exists()) {
            outputFile.delete()
        }

        val safeAspect = projectAspectRatio.coerceIn(0.4f, 2.5f)
        val evenHeightPx = ((profile.targetHeightPx / 2) * 2).coerceAtLeast(16)
        val evenWidthPx = ((((evenHeightPx * safeAspect).roundToInt() + 1) / 2) * 2).coerceAtLeast(16)

        activeProfile = profile
        _exportState.value = ExportJobState.Exporting(profile = profile, progressPercent = 0)

        val encoderFactory = DefaultEncoderFactory.Builder(context.applicationContext)
            .setRequestedVideoEncoderSettings(
                VideoEncoderSettings.Builder()
                    .setBitrate(profile.videoBitrateBps)
                    .build(),
            )
            .setRequestedAudioEncoderSettings(
                AudioEncoderSettings.Builder()
                    .setBitrate(profile.audioBitrateBps)
                    .build(),
            )
            .build()

        val transformer = Transformer.Builder(context.applicationContext)
            .setVideoMimeType(if (profile.preferHevc) MimeTypes.VIDEO_H265 else MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .setEncoderFactory(encoderFactory)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    stopPolling()
                    activeTransformer = null
                    _exportState.value = ExportJobState.Completed(
                        outputPath = outputFile.absolutePath,
                        profile = profile,
                        durationMs = exportResult.durationMs,
                    )
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException,
                ) {
                    stopPolling()
                    activeTransformer = null
                    _exportState.value = ExportJobState.Failed(
                        exportException.message ?: "Offline Media3 export failed.",
                    )
                }
            })
            .build()

        val hasVideoWithPotentialAudio = primaryLayers.any { !(it.isFreezeFrame && !it.snapshotUri.isNullOrBlank()) }
        val trackTypes = if (hasVideoWithPotentialAudio) {
            setOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_VIDEO)
        } else {
            setOf(C.TRACK_TYPE_VIDEO)
        }
        val sequenceBuilder = EditedMediaItemSequence.Builder(trackTypes)
        var cursorMs = 0L
        for (layer in primaryLayers) {
            val gapMs = layer.startMs - cursorMs
            if (gapMs > 0L) {
                sequenceBuilder.addGap(gapMs * 1_000L)
            }
            val item = buildEditedMediaItem(
                layer = layer,
                overlappingTextLayers = textLayers.filter { t ->
                    t.startMs < layer.endMs && t.endMs > layer.startMs
                },
                projectAspectRatio = safeAspect,
                targetWidthPx = evenWidthPx,
                targetHeightPx = evenHeightPx,
                colorGrade = colorGrade,
                profile = profile,
            )
            sequenceBuilder.addItem(item)
            cursorMs = maxOf(cursorMs, layer.endMs)
        }

        val composition = Composition.Builder(listOf(sequenceBuilder.build())).build()
        activeTransformer = transformer
        try {
            transformer.start(composition, outputFile.absolutePath)
            mainHandler.post(progressPoller)
        } catch (t: Throwable) {
            activeTransformer = null
            activeProfile = null
            _exportState.value = ExportJobState.Failed(
                t.localizedMessage ?: "Unable to initialize offline Media3 export.",
            )
        }
    }

    private fun buildEditedMediaItem(
        layer: PreviewLayerSpec,
        overlappingTextLayers: List<PreviewLayerSpec>,
        projectAspectRatio: Float,
        targetWidthPx: Int,
        targetHeightPx: Int,
        colorGrade: ColorGradeSpec,
        profile: ExportPresetProfile,
    ): EditedMediaItem {
        // Always export from original source (or snapshot PNG for freeze frames), never proxyUri
        val useFreezeStill = layer.isFreezeFrame && !layer.snapshotUri.isNullOrBlank()
        val exportUri = if (useFreezeStill) layer.snapshotUri!! else layer.mediaUri
        val startMs = layer.sourceOffsetMs.coerceAtLeast(0L)
        val endMs = (startMs + layer.durationMs).coerceAtLeast(startMs + 100L)

        val mediaItemBuilder = MediaItem.Builder()
            .setMediaId("${layer.clipId}_${layer.startMs}")
            .setUri(exportUri)
        if (useFreezeStill) {
            // Mandatory in Media3 1.9+ for static image assets inside sequences
            mediaItemBuilder.setImageDurationMs(layer.durationMs.coerceAtLeast(250L))
        } else {
            mediaItemBuilder.setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(startMs)
                    .setEndPositionMs(endMs)
                    .build(),
            )
        }

        val videoEffects = ArrayList<Effect>(5)
        // 1. Apply 1D LUT + exposure/contrast/saturation on raw clip pixels BEFORE Presentation boxing
        //    so 9:16 / 1:1 pillarbox or letterbox margins remain pure #000000 black.
        videoEffects += RornColorGradeGlEffect(colorGrade)
        // 2. Presentation enforces exact even project width & height (aspect-fit 9:16, 1:1, 16:9 cleanly)
        videoEffects += Presentation.createForWidthAndHeight(
            targetWidthPx,
            targetHeightPx,
            Presentation.LAYOUT_SCALE_TO_FIT,
        )
        // 3. Preview-matched spatial transform matrix applied cleanly inside project canvas
        videoEffects += Media3ExportTransformMapper.toMatrixTransformation(
            transform = layer.transform,
            projectAspectRatio = projectAspectRatio,
            sourceAspectRatio = projectAspectRatio,
        )
        // 4. Full-cycle In / Hold / Out clip transition shader
        if (layer.transition.isActive) {
            videoEffects += RornTransitionGlEffect(
                spec = layer.transition,
                clipDurationMs = layer.durationMs,
                projectAspectRatio = projectAspectRatio,
            )
        }
        // 5. Styled Text Overlays rendered cleanly above grade & clip transitions
        if (overlappingTextLayers.isNotEmpty()) {
            val overlays = ArrayList<TextureOverlay>(overlappingTextLayers.size)
            for (textLayer in overlappingTextLayers) {
                val style = textLayer.textOverlay ?: continue
                val bitmap = TextBitmapRasterizer.getOrRenderBitmap(style)
                val transitionScratch = TransitionFrameParams()
                overlays += object : BitmapOverlay() {
                    override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap

                    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
                        val timelineMs = layer.startMs + (presentationTimeUs / 1_000L)
                        if (timelineMs < textLayer.startMs || timelineMs >= textLayer.endMs) {
                            return StaticOverlaySettings.Builder()
                                .setAlphaScale(0f)
                                .build()
                        }
                        TransitionEvaluator.evaluateInto(
                            spec = textLayer.transition,
                            localTimeMs = (timelineMs - textLayer.startMs).coerceAtLeast(0L),
                            clipDurationMs = textLayer.durationMs,
                            out = transitionScratch,
                        )
                        val animatedTransform = if (transitionScratch.isActive) {
                            textLayer.transform.copy(
                                x = textLayer.transform.x + transitionScratch.translateNormX,
                                y = textLayer.transform.y + transitionScratch.translateNormY,
                                scaleX = textLayer.transform.scaleX * transitionScratch.scaleMultiplier,
                                scaleY = textLayer.transform.scaleY * transitionScratch.scaleMultiplier,
                                rotationDeg = textLayer.transform.rotationDeg + transitionScratch.rotationDegOffset,
                                opacity = textLayer.transform.opacity * transitionScratch.visibility,
                            )
                        } else {
                            textLayer.transform
                        }
                        return Media3ExportTransformMapper.toOverlaySettings(animatedTransform)
                    }
                }
            }
            if (overlays.isNotEmpty()) {
                videoEffects += Media3ExportTransformMapper.buildOverlayEffect(overlays)
            }
        }

        val builder = EditedMediaItem.Builder(mediaItemBuilder.build())
            .setFrameRate(profile.targetFps)
            .setEffects(Effects(emptyList(), videoEffects))
        if (useFreezeStill) {
            builder.setDurationUs(layer.durationMs.coerceAtLeast(250L) * 1_000L)
        }
        return builder.build()
    }

    fun cancelExport() {
        stopPolling()
        activeTransformer?.cancel()
        activeTransformer = null
        activeProfile = null
        if (_exportState.value is ExportJobState.Exporting) {
            _exportState.value = ExportJobState.Idle
        }
    }

    fun dismissExportResult() {
        if (_exportState.value !is ExportJobState.Exporting) {
            _exportState.value = ExportJobState.Idle
        }
    }

    fun release() {
        cancelExport()
        mainHandler.removeCallbacksAndMessages(null)
    }

    private fun stopPolling() {
        mainHandler.removeCallbacks(progressPoller)
    }

    private companion object {
        const val PROGRESS_POLL_INTERVAL_MS = 120L
    }
}
