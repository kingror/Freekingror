package com.rorn.editor.data.media

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

/**
 * Extracts exact video frames on [Dispatchers.IO] without stalling playback or the GL thread,
 * writing PNG freeze/snapshot files to app-private storage for timeline freeze clips & reference cards.
 */
class FreezeFrameCaptureService(
    private val context: Context,
) {

    data class CapturedFrameResult(
        val fileUri: String,
        val aspectRatio: Float,
    )

    suspend fun captureExactFrameToFile(
        mediaUri: String,
        sourceTimeMs: Long,
        fallbackAspectRatio: Float,
    ): CapturedFrameResult? = withContext(Dispatchers.IO) {
        val retriever = MediaMetadataRetriever()
        var bitmap: Bitmap? = null
        try {
            val parsed = Uri.parse(mediaUri)
            if (parsed.scheme == "file" && !parsed.path.isNullOrBlank()) {
                retriever.setDataSource(parsed.path)
            } else {
                retriever.setDataSource(context.applicationContext, parsed)
            }
            bitmap = retriever.getFrameAtTime(
                sourceTimeMs.coerceAtLeast(0L) * 1_000L,
                MediaMetadataRetriever.OPTION_CLOSEST,
            ) ?: retriever.getFrameAtTime(
                sourceTimeMs.coerceAtLeast(0L) * 1_000L,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
            )
            val frame = bitmap ?: return@withContext null
            val aspect = if (frame.height > 0) {
                (frame.width.toFloat() / frame.height.toFloat()).coerceIn(0.4f, 2.5f)
            } else {
                fallbackAspectRatio
            }
            val dir = File(context.applicationContext.filesDir, "freeze_frames").apply { mkdirs() }
            val outFile = File(dir, "rorn_frame_${System.currentTimeMillis()}.png")
            FileOutputStream(outFile).use { stream ->
                frame.compress(Bitmap.CompressFormat.PNG, 96, stream)
            }
            CapturedFrameResult(
                fileUri = Uri.fromFile(outFile).toString(),
                aspectRatio = aspect,
            )
        } catch (_: Exception) {
            null
        } finally {
            bitmap?.recycle()
            runCatching { retriever.release() }
        }
    }
}
