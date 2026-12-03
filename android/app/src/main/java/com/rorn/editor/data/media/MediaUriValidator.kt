package com.rorn.editor.data.media

import android.content.Context
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.rorn.editor.domain.model.MediaProbeResult
import com.rorn.editor.domain.model.MissingMediaIssue
import com.rorn.editor.domain.model.PreviewLayerSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Offline URI & storage-access validator protecting RORN against moved, deleted, or
 * permission-revoked clips when reopening saved projects or starting Media3 exports.
 */
object MediaUriValidator {

    suspend fun findMissingMediaIssues(
        context: Context,
        layers: List<PreviewLayerSpec>,
    ): List<MissingMediaIssue> = withContext(Dispatchers.IO) {
        val issues = ArrayList<MissingMediaIssue>()
        for (layer in layers) {
            if (layer.isTextLayer) continue

            val checkingSnapshot = layer.isFreezeFrame && !layer.snapshotUri.isNullOrBlank()
            val targetUri = if (checkingSnapshot) layer.snapshotUri!! else layer.mediaUri
            if (!isUriAccessibleSync(context, targetUri)) {
                val fallbackName = targetUri.substringAfterLast('/').takeIf { it.isNotBlank() } ?: layer.clipId
                issues += MissingMediaIssue(
                    clipId = layer.clipId,
                    clipLabel = fallbackName,
                    expectedUri = targetUri,
                    isFreezeSnapshot = checkingSnapshot,
                )
            }
        }
        issues
    }

    fun isUriAccessibleSync(context: Context, uriString: String?): Boolean {
        if (uriString.isNullOrBlank()) return false
        return try {
            val parsed = Uri.parse(uriString)
            val scheme = parsed.scheme?.lowercase()
            when {
                scheme == null || scheme == "file" -> {
                    val path = parsed.path ?: uriString
                    if (path.isBlank()) {
                        false
                    } else {
                        val file = File(path)
                        file.exists() && file.isFile && file.canRead() && file.length() > 0L
                    }
                }
                scheme == "content" -> {
                    context.contentResolver.openAssetFileDescriptor(parsed, "r")?.use { afd ->
                        afd.length != 0L
                    } ?: false
                }
                else -> false
            }
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalArgumentException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Safely probes true oriented display aspect ratio (handling 90/270-degree portrait rotation metadata)
     * when a user relinks a missing clip to a 9:16, 16:9, or 1:1 media asset.
     */
    suspend fun probeMedia(
        context: Context,
        uriString: String,
    ): MediaProbeResult = withContext(Dispatchers.IO) {
        if (!isUriAccessibleSync(context, uriString)) {
            return@withContext MediaProbeResult(accessible = false, aspectRatio = null)
        }
        val uri = Uri.parse(uriString)
        val mime = runCatching { context.contentResolver.getType(uri) }.getOrNull().orEmpty().lowercase()

        if (mime.startsWith("image/") || uriString.endsWith(".png", ignoreCase = true) ||
            uriString.endsWith(".jpg", ignoreCase = true) || uriString.endsWith(".jpeg", ignoreCase = true)
        ) {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            runCatching {
                if (uri.scheme.isNullOrBlank() || uri.scheme == "file") {
                    BitmapFactory.decodeFile(uri.path ?: uriString, bounds)
                } else {
                    context.contentResolver.openInputStream(uri)?.use { stream ->
                        BitmapFactory.decodeStream(stream, null, bounds)
                    }
                }
            }
            if (bounds.outWidth > 0 && bounds.outHeight > 0) {
                val aspect = (bounds.outWidth.toFloat() / bounds.outHeight.toFloat()).coerceIn(0.25f, 4.0f)
                return@withContext MediaProbeResult(accessible = true, aspectRatio = aspect)
            }
        }

        val retriever = MediaMetadataRetriever()
        return@withContext try {
            if (uri.scheme.isNullOrBlank() || uri.scheme == "file") {
                retriever.setDataSource(uri.path ?: uriString)
            } else {
                retriever.setDataSource(context, uri)
            }
            val w = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            val h = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            val rot = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (w > 0 && h > 0) {
                val rotated = rot == 90 || rot == 270
                val dispW = if (rotated) h else w
                val dispH = if (rotated) w else h
                val aspect = (dispW.toFloat() / dispH.toFloat()).coerceIn(0.25f, 4.0f)
                MediaProbeResult(accessible = true, aspectRatio = aspect)
            } else {
                MediaProbeResult(accessible = true, aspectRatio = null)
            }
        } catch (_: Exception) {
            MediaProbeResult(accessible = true, aspectRatio = null)
        } finally {
            runCatching { retriever.release() }
        }
    }
}
