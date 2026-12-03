package com.rorn.editor.engine.player

import android.content.Context
import android.media.MediaFormat
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Surface
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.video.VideoFrameMetadataListener
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.ProxyMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class PlaybackUiSnapshot(
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val isPlaying: Boolean = false,
    val playbackError: String? = null,
)

/**
 * Stutter-free AndroidX Media3 [ExoPlayer] controller feeding frames directly into our
 * OpenGL ES [Surface] via hardware codec async queueing, Proxy / Draft stream routing,
 * clipped multi-segment timeline sync, and exact In-Out [LoopRegion] repeat playback.
 */
@OptIn(UnstableApi::class)
class Media3PreviewEngine(
    context: Context,
    private val onVideoFramePresented: (() -> Unit)? = null,
    private val onPlaybackError: ((String) -> Unit)? = null,
) {

    private val loadControl = DefaultLoadControl.Builder()
        .setBufferDurationsMs(
            /* minBufferMs = */ 1_500,
            /* maxBufferMs = */ 8_000,
            /* bufferForPlaybackMs = */ 250,
            /* bufferForPlaybackAfterRebufferMs = */ 600,
        )
        .setTargetBufferBytes(10 * 1024 * 1024)
        .setPrioritizeTimeOverSizeThresholds(true)
        .build()

    private val renderersFactory = DefaultRenderersFactory(context.applicationContext)
        .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
        .setEnableDecoderFallback(true)

    private val player: ExoPlayer = ExoPlayer.Builder(context.applicationContext, renderersFactory)
        .setLoadControl(loadControl)
        .build()
        .apply {
            videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT
            repeatMode = Player.REPEAT_MODE_OFF
            setVideoFrameMetadataListener(object : VideoFrameMetadataListener {
                override fun onVideoFrameAboutToBeRendered(
                    presentationTimeUs: Long,
                    releaseTimeNs: Long,
                    format: Format,
                    mediaFormat: MediaFormat?,
                ) {
                    onVideoFramePresented?.invoke()
                }
            })
        }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val _playbackState = MutableStateFlow(PlaybackUiSnapshot())
    val playbackState: StateFlow<PlaybackUiSnapshot> = _playbackState.asStateFlow()

    private var lastUiEmitElapsedMs = 0L
    private var attachedSurface: Surface? = null
    private var activeLoopRegion = LoopRegion()
    private var lastSyncedSequenceKey: String? = null
    @Volatile
    private var lastPlaybackError: String? = null

    private val throttledTicker = object : Runnable {
        override fun run() {
            val posMs = player.currentPosition.coerceAtLeast(0L)
            val loop = clampLoopToDuration(activeLoopRegion)
            if (loop.enabled && loop.isValid && player.isPlaying && posMs >= loop.outMs) {
                seekExactToLoopStart(loop.inMs)
                lastUiEmitElapsedMs = SystemClock.elapsedRealtime()
                emitSnapshotNow()
            } else {
                val now = SystemClock.elapsedRealtime()
                if (now - lastUiEmitElapsedMs >= UI_EMIT_INTERVAL_MS) {
                    lastUiEmitElapsedMs = now
                    emitSnapshotNow()
                }
            }
            if (player.isPlaying) {
                mainHandler.postDelayed(this, UI_EMIT_INTERVAL_MS)
            }
        }
    }

    init {
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                emitSnapshotNow()
                mainHandler.removeCallbacks(throttledTicker)
                if (isPlaying) {
                    mainHandler.post(throttledTicker)
                }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                val loop = clampLoopToDuration(activeLoopRegion)
                if (playbackState == Player.STATE_ENDED && loop.enabled && loop.isValid) {
                    seekExactToLoopStart(loop.inMs)
                    player.playWhenReady = true
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                val message = error.localizedMessage
                    ?.takeIf { it.isNotBlank() }
                    ?: "Playback error (${error.errorCodeName}). Source file may be moved or unsupported."
                lastPlaybackError = message
                emitSnapshotNow()
                onPlaybackError?.invoke(message)
            }
        })
    }

    fun clearPlaybackError() {
        if (lastPlaybackError != null) {
            lastPlaybackError = null
            emitSnapshotNow()
        }
    }

    fun attachGlSurface(surface: Surface) {
        attachedSurface = surface
        player.setVideoSurface(surface)
    }

    fun loadTimelineUris(uris: List<String>) {
        val items = uris.map { MediaItem.fromUri(it) }
        lastSyncedSequenceKey = null
        player.setMediaItems(items)
        player.prepare()
    }

    /**
     * Synchronizes ExoPlayer's clipped MediaItem sequence whenever timeline clip boundaries,
     * trim offsets, proxy playback streams, missing-media exclusions, or order change
     * (no-op on transform-only drag/pinch gestures).
     */
    fun syncTimelineClips(
        layers: List<PreviewLayerSpec>,
        proxyMode: ProxyMode = ProxyMode.AUTO_DRAFT,
        unavailableClipIds: Set<String> = emptySet(),
    ) {
        val primary = layers
            .filter { !it.isOverlay && it.clipId !in unavailableClipIds }
            .sortedBy { it.startMs }

        val signature = buildString {
            append(proxyMode.name)
            for (it in primary) {
                val isFreezeStill = it.isFreezeFrame && !it.snapshotUri.isNullOrBlank()
                val activeUri = if (isFreezeStill) it.snapshotUri!! else resolveExoPlaybackUri(it, proxyMode)
                append('|')
                append(it.clipId).append(':')
                append(activeUri).append(':')
                append(isFreezeStill).append(':')
                append(it.startMs).append(':')
                append(it.sourceOffsetMs).append(':')
                append(it.durationMs)
            }
        }
        if (signature == lastSyncedSequenceKey) return
        lastSyncedSequenceKey = signature
        lastPlaybackError = null

        if (primary.isEmpty()) {
            player.clearMediaItems()
            emitSnapshotNow()
            return
        }

        val items = primary.map { layer ->
            val isFreezeStill = layer.isFreezeFrame && !layer.snapshotUri.isNullOrBlank()
            val playbackUri = if (isFreezeStill) {
                layer.snapshotUri!!
            } else {
                resolveExoPlaybackUri(layer, proxyMode)
            }
            val builder = MediaItem.Builder()
                .setMediaId(layer.clipId)
                .setUri(playbackUri)
            if (isFreezeStill) {
                builder.setImageDurationMs(layer.durationMs.coerceAtLeast(250L))
            } else {
                val startPos = layer.sourceOffsetMs.coerceAtLeast(0L)
                val endPos = (startPos + layer.durationMs).coerceAtLeast(startPos + 100L)
                builder.setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(startPos)
                        .setEndPositionMs(endPos)
                        .build(),
                )
            }
            builder.build()
        }

        val resumePosMs = player.currentPosition.coerceAtLeast(0L)
        val wasPlaying = player.playWhenReady
        player.setMediaItems(items, /* resetPosition = */ false)
        player.prepare()
        val totalPrimaryMs = primary.maxOf { it.endMs }.coerceAtLeast(1L)
        player.seekTo(resumePosMs.coerceIn(0L, totalPrimaryMs))
        player.playWhenReady = wasPlaying
        emitSnapshotNow()
    }

    private fun resolveExoPlaybackUri(layer: PreviewLayerSpec, proxyMode: ProxyMode): String {
        return when (proxyMode) {
            ProxyMode.OFF -> layer.mediaUri
            ProxyMode.AUTO_DRAFT, ProxyMode.FORCE_PROXY ->
                layer.proxyUri?.takeIf { it.isNotBlank() } ?: layer.mediaUri
        }
    }

    fun updateLoopRegion(loopRegion: LoopRegion) {
        activeLoopRegion = loopRegion
        val loop = clampLoopToDuration(loopRegion)
        if (loop.enabled && loop.isValid && player.isPlaying) {
            val currentPos = player.currentPosition
            if (currentPos < loop.inMs || currentPos >= loop.outMs) {
                seekExactToLoopStart(loop.inMs)
                emitSnapshotNow()
            }
        }
    }

    fun setPlayWhenReady(play: Boolean) {
        val loop = clampLoopToDuration(activeLoopRegion)
        if (play && loop.enabled && loop.isValid) {
            val pos = player.currentPosition
            if (pos < loop.inMs || pos >= loop.outMs) {
                seekExactToLoopStart(loop.inMs)
            }
        }
        player.setSeekParameters(
            if (play) SeekParameters.DEFAULT else SeekParameters.CLOSEST_SYNC,
        )
        player.playWhenReady = play
    }

    fun seekTo(positionMs: Long, isInteractiveScrub: Boolean) {
        player.setSeekParameters(
            if (isInteractiveScrub) SeekParameters.CLOSEST_SYNC else SeekParameters.EXACT,
        )
        val totalDur = player.duration
        val clampedPos = if (totalDur != C.TIME_UNSET && totalDur > 0L) {
            positionMs.coerceIn(0L, totalDur)
        } else {
            positionMs.coerceAtLeast(0L)
        }
        player.seekTo(clampedPos)
        val now = SystemClock.elapsedRealtime()
        if (!isInteractiveScrub || now - lastUiEmitElapsedMs >= UI_EMIT_INTERVAL_MS) {
            lastUiEmitElapsedMs = now
            emitSnapshotNow()
        }
    }

    private fun seekExactToLoopStart(inMs: Long) {
        // Exact seek prevents CLOSEST_SYNC from overshooting past loop.outMs into an infinite seek loop.
        player.setSeekParameters(SeekParameters.EXACT)
        player.seekTo(inMs)
    }

    private fun clampLoopToDuration(loop: LoopRegion): LoopRegion {
        val dur = player.duration
        if (dur == C.TIME_UNSET || dur <= 0L) return loop
        val clampedOut = loop.outMs.coerceAtMost(dur)
        val clampedIn = loop.inMs.coerceIn(0L, (clampedOut - LoopRegion.MIN_LOOP_SPAN_MS).coerceAtLeast(0L))
        return loop.copy(inMs = clampedIn, outMs = clampedOut)
    }

    private fun emitSnapshotNow() {
        _playbackState.value = PlaybackUiSnapshot(
            positionMs = player.currentPosition.coerceAtLeast(0L),
            durationMs = player.duration.coerceAtLeast(0L),
            isPlaying = player.isPlaying,
            playbackError = lastPlaybackError,
        )
    }

    fun release() {
        mainHandler.removeCallbacksAndMessages(null)
        if (attachedSurface != null) {
            player.clearVideoSurface(attachedSurface)
            attachedSurface = null
        }
        player.release()
    }

    private companion object {
        const val UI_EMIT_INTERVAL_MS = 33L // ~30Hz Compose HUD cadence while GL runs at display vsync
    }
}
