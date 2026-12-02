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
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.video.VideoFrameMetadataListener
import com.rorn.editor.domain.model.LoopRegion
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class PlaybackUiSnapshot(
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val isPlaying: Boolean = false,
)

/**
 * Stutter-free AndroidX Media3 [ExoPlayer] controller feeding frames directly into our
 * OpenGL ES [Surface] via hardware codec async queueing, non-blocking [VideoFrameMetadataListener]
 * telemetry, and In-Out [LoopRegion] repeat playback.
 */
@OptIn(UnstableApi::class)
class Media3PreviewEngine(
    context: Context,
    private val onVideoFramePresented: (() -> Unit)? = null,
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

    private val throttledTicker = object : Runnable {
        override fun run() {
            val posMs = player.currentPosition.coerceAtLeast(0L)
            val loop = activeLoopRegion
            if (loop.enabled && loop.isValid && player.isPlaying && posMs >= loop.outMs) {
                player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
                player.seekTo(loop.inMs)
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
                if (playbackState == Player.STATE_ENDED && activeLoopRegion.enabled && activeLoopRegion.isValid) {
                    player.seekTo(activeLoopRegion.inMs)
                    player.playWhenReady = true
                }
            }
        })
    }

    fun attachGlSurface(surface: Surface) {
        attachedSurface = surface
        player.setVideoSurface(surface)
    }

    fun loadTimelineUris(uris: List<String>) {
        val items = uris.map { MediaItem.fromUri(it) }
        player.setMediaItems(items)
        player.prepare()
    }

    fun updateLoopRegion(loopRegion: LoopRegion) {
        activeLoopRegion = loopRegion
        if (loopRegion.enabled && loopRegion.isValid && player.isPlaying) {
            val currentPos = player.currentPosition
            if (currentPos < loopRegion.inMs || currentPos >= loopRegion.outMs) {
                player.seekTo(loopRegion.inMs)
            }
        }
    }

    fun setPlayWhenReady(play: Boolean) {
        if (play && activeLoopRegion.enabled && activeLoopRegion.isValid) {
            val pos = player.currentPosition
            if (pos < activeLoopRegion.inMs || pos >= activeLoopRegion.outMs) {
                player.seekTo(activeLoopRegion.inMs)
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
        player.seekTo(positionMs.coerceAtLeast(0L))
        val now = SystemClock.elapsedRealtime()
        if (!isInteractiveScrub || now - lastUiEmitElapsedMs >= UI_EMIT_INTERVAL_MS) {
            lastUiEmitElapsedMs = now
            emitSnapshotNow()
        }
    }

    private fun emitSnapshotNow() {
        _playbackState.value = PlaybackUiSnapshot(
            positionMs = player.currentPosition.coerceAtLeast(0L),
            durationMs = player.duration.coerceAtLeast(0L),
            isPlaying = player.isPlaying,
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
