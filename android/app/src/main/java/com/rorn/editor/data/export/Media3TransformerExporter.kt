package com.rorn.editor.data.export

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.Presentation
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
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.ExportJobState
import com.rorn.editor.domain.model.ExportPresetProfile
import com.rorn.editor.domain.model.PreviewLayerSpec
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import kotlin.math.abs

/**
 * Offline AndroidX Media3 [Transformer] exporter mapping RORN [ExportPresetProfile]
 * (Fast Draft / Balanced 1080p / High Quality), clip transforms, and color grade adjustments
 * into hardware-accelerated MP4/HEVC output.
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
        if (primaryLayers.isEmpty()) {
            _exportState.value = ExportJobState.Failed("No timeline clips available to export.")
            return
        }

        outputFile.parentFile?.mkdirs()
        if (outputFile.exists()) {
            outputFile.delete()
        }

        activeProfile = profile
        _exportState.value = ExportJobState.Exporting(profile = profile, progressPercent = 0)

        val encoderFactory = DefaultEncoderFactory.Builder(context.applicationContext)
            .setRequestedVideoEncoderSettings(
                VideoEncoderSettings.Builder()
                    .setBitrate(profile.videoBitrateBps)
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

        val editedItems = primaryLayers.map { layer ->
            buildEditedMediaItem(
                layer = layer,
                projectAspectRatio = projectAspectRatio,
                colorGrade = colorGrade,
                profile = profile,
            )
        }

        val composition = Composition.Builder(listOf(EditedMediaItemSequence(editedItems))).build()
        activeTransformer = transformer
        transformer.start(composition, outputFile.absolutePath)
        mainHandler.post(progressPoller)
    }

    private fun buildEditedMediaItem(
        layer: PreviewLayerSpec,
        projectAspectRatio: Float,
        colorGrade: ColorGradeSpec,
        profile: ExportPresetProfile,
    ): EditedMediaItem {
        val mediaItem = MediaItem.Builder()
            .setMediaId("${layer.clipId}_${layer.startMs}")
            .setUri(layer.mediaUri)
            .setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(layer.sourceOffsetMs.coerceAtLeast(0L))
                    .setEndPositionMs((layer.sourceOffsetMs + layer.durationMs).coerceAtLeast(layer.sourceOffsetMs + 100L))
                    .build(),
            )
            .build()

        val videoEffects = ArrayList<Effect>(5)
        videoEffects += Media3ExportTransformMapper.toMatrixTransformation(
            transform = layer.transform,
            projectAspectRatio = projectAspectRatio,
            sourceAspectRatio = layer.mediaAspectRatio,
        )

        // Apply active color grade adjustments proportionally to match OpenGL preview
        if (abs(colorGrade.exposure - 1f) > 0.005f) {
            val brightnessDelta = (colorGrade.exposure - 1f).coerceIn(-0.8f, 0.8f)
            videoEffects += Brightness(brightnessDelta)
        }
        if (abs(colorGrade.contrast - 1f) > 0.005f) {
            val contrastDelta = (colorGrade.contrast - 1f).coerceIn(-0.9f, 0.9f)
            videoEffects += Contrast(contrastDelta)
        }
        if (abs(colorGrade.saturation - 1f) > 0.005f) {
            val satDelta = ((colorGrade.saturation - 1f) * 100f).coerceIn(-100f, 100f)
            videoEffects += HslAdjustment.Builder()
                .adjustSaturation(satDelta)
                .build()
        }

        videoEffects += Presentation.createForHeight(profile.targetHeightPx)

        return EditedMediaItem.Builder(mediaItem)
            .setFrameRate(profile.targetFps)
            .setEffects(Effects(emptyList(), videoEffects))
            .build()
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

    private fun stopPolling() {
        mainHandler.removeCallbacks(progressPoller)
    }

    private companion object {
        const val PROGRESS_POLL_INTERVAL_MS = 120L
    }
}
