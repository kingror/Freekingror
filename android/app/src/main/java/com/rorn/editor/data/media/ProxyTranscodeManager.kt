package com.rorn.editor.data.media

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Generates lightweight 540p H.264 draft proxy clips in app cache for smooth, hitch-free scrubbing
 * and multi-clip playback on 4K sources or low-RAM phones while leaving original URIs untouched for export.
 */
@OptIn(UnstableApi::class)
class ProxyTranscodeManager(
    private val context: Context,
) {
    private val _isGenerating = MutableStateFlow(false)
    val isGenerating: StateFlow<Boolean> = _isGenerating.asStateFlow()

    private val completedProxies = ConcurrentHashMap<String, String>()
    private val inFlight = ConcurrentHashMap.newKeySet<String>()
    private var activeTransformer: Transformer? = null

    fun getCachedProxyUri(sourceUri: String): String? = completedProxies[sourceUri]

    fun ensureProxyAsync(
        sourceUri: String,
        onProxyReady: (sourceUri: String, proxyUri: String) -> Unit,
    ) {
        if (sourceUri.isBlank()) return
        if (!MediaUriValidator.isUriAccessibleSync(context, sourceUri)) return
        completedProxies[sourceUri]?.let { cached ->
            onProxyReady(sourceUri, cached)
            return
        }

        val proxyDir = File(context.applicationContext.cacheDir, "proxies").apply { mkdirs() }
        val key = sourceUri.hashCode().toUInt().toString(16)
        val outFile = File(proxyDir, "proxy_${key}_540p.mp4")
        if (outFile.exists() && outFile.length() > 16_384L) {
            val uri = Uri.fromFile(outFile).toString()
            completedProxies[sourceUri] = uri
            onProxyReady(sourceUri, uri)
            return
        }

        if (!inFlight.add(sourceUri)) return
        _isGenerating.value = true

        val encoderFactory = DefaultEncoderFactory.Builder(context.applicationContext)
            .setRequestedVideoEncoderSettings(
                VideoEncoderSettings.Builder()
                    .setBitrate(2_200_000)
                    .build(),
            )
            .build()

        val transformer = Transformer.Builder(context.applicationContext)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .setEncoderFactory(encoderFactory)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    inFlight.remove(sourceUri)
                    _isGenerating.value = inFlight.isNotEmpty()
                    activeTransformer = null
                    val proxyUri = Uri.fromFile(outFile).toString()
                    completedProxies[sourceUri] = proxyUri
                    onProxyReady(sourceUri, proxyUri)
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException,
                ) {
                    inFlight.remove(sourceUri)
                    _isGenerating.value = inFlight.isNotEmpty()
                    activeTransformer = null
                    runCatching { outFile.delete() }
                }
            })
            .build()

        val item = EditedMediaItem.Builder(MediaItem.fromUri(sourceUri))
            .setFrameRate(30)
            .setEffects(Effects(emptyList(), listOf(Presentation.createForHeight(540))))
            .build()

        activeTransformer = transformer
        try {
            val sequence = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_VIDEO))
                .addItem(item)
                .build()
            transformer.start(
                Composition.Builder(listOf(sequence)).build(),
                outFile.absolutePath,
            )
        } catch (_: Throwable) {
            inFlight.remove(sourceUri)
            _isGenerating.value = inFlight.isNotEmpty()
            activeTransformer = null
            runCatching { outFile.delete() }
        }
    }

    fun release() {
        activeTransformer?.cancel()
        activeTransformer = null
        inFlight.clear()
        _isGenerating.value = false
    }
}
