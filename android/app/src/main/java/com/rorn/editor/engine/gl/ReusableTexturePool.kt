package com.rorn.editor.engine.gl

import android.graphics.Bitmap
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils

/**
 * Reuses OpenGL ES external OES video textures, cached 2D bitmap textures (freeze frames / text),
 * and offscreen scratch 2D textures / FBOs across scrub resolution changes and layer switches,
 * avoiding per-frame VRAM/GC churn on low-memory Android devices.
 *
 * Must be called exclusively on the GLRenderer thread.
 */
class ReusableTexturePool {

    private val oesTextures = ArrayList<Int>(MAX_POOL_SIZE)
    private val fboTextures = HashMap<Long, Int>(4)
    private val fbos = ArrayList<Int>(4)
    private val scratchIds = IntArray(1)

    // Allocation-free primitive LRU table for up to 12 static 2D textures (freeze frames / text bitmaps)
    private val bitmapKeys = IntArray(MAX_BITMAP_TEXTURES)
    private val bitmapTexIds = IntArray(MAX_BITMAP_TEXTURES)
    private val bitmapAspects = FloatArray(MAX_BITMAP_TEXTURES)
    private val bitmapLastUsed = LongArray(MAX_BITMAP_TEXTURES)
    private var bitmapCount = 0
    private var bitmapUseSeq = 0L

    fun acquireOesTexture(): Int {
        if (oesTextures.isNotEmpty()) {
            return oesTextures.removeAt(oesTextures.lastIndex)
        }
        GLES20.glGenTextures(1, scratchIds, 0)
        val texId = scratchIds[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)
        GLES20.glTexParameteri(
            GLES11Ext.GL_TEXTURE_EXTERNAL_OES,
            GLES20.GL_TEXTURE_MIN_FILTER,
            GLES20.GL_LINEAR,
        )
        GLES20.glTexParameteri(
            GLES11Ext.GL_TEXTURE_EXTERNAL_OES,
            GLES20.GL_TEXTURE_MAG_FILTER,
            GLES20.GL_LINEAR,
        )
        GLES20.glTexParameteri(
            GLES11Ext.GL_TEXTURE_EXTERNAL_OES,
            GLES20.GL_TEXTURE_WRAP_S,
            GLES20.GL_CLAMP_TO_EDGE,
        )
        GLES20.glTexParameteri(
            GLES11Ext.GL_TEXTURE_EXTERNAL_OES,
            GLES20.GL_TEXTURE_WRAP_T,
            GLES20.GL_CLAMP_TO_EDGE,
        )
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, 0)
        return texId
    }

    fun releaseOesTexture(texId: Int) {
        if (texId == 0) return
        if (oesTextures.size < MAX_POOL_SIZE) {
            oesTextures.add(texId)
        } else {
            scratchIds[0] = texId
            GLES20.glDeleteTextures(1, scratchIds, 0)
        }
    }

    /** Zero-allocation lookup for an already-uploaded 2D Bitmap texture (returns 0 on miss). */
    fun findBitmapTextureId(key: Int): Int {
        for (i in 0 until bitmapCount) {
            if (bitmapKeys[i] == key) {
                bitmapLastUsed[i] = ++bitmapUseSeq
                return bitmapTexIds[i]
            }
        }
        return 0
    }

    fun findBitmapAspect(key: Int, fallbackAspect: Float): Float {
        for (i in 0 until bitmapCount) {
            if (bitmapKeys[i] == key) {
                return bitmapAspects[i]
            }
        }
        return fallbackAspect
    }

    /** Uploads a 2D Bitmap into an LRU slot on the GL thread without leaking VRAM. */
    fun uploadBitmapTexture2D(key: Int, bitmap: Bitmap): Int {
        if (bitmap.isRecycled) return 0
        val existing = findBitmapTextureId(key)
        if (existing != 0) return existing

        val slot = if (bitmapCount < MAX_BITMAP_TEXTURES) {
            bitmapCount++
            bitmapCount - 1
        } else {
            var lruIdx = 0
            var minSeq = bitmapLastUsed[0]
            for (i in 1 until MAX_BITMAP_TEXTURES) {
                if (bitmapLastUsed[i] < minSeq) {
                    minSeq = bitmapLastUsed[i]
                    lruIdx = i
                }
            }
            if (bitmapTexIds[lruIdx] != 0) {
                scratchIds[0] = bitmapTexIds[lruIdx]
                GLES20.glDeleteTextures(1, scratchIds, 0)
            }
            lruIdx
        }

        // Drain stale GL errors before checking texture upload health
        while (GLES20.glGetError() != GLES20.GL_NO_ERROR) Unit

        GLES20.glGenTextures(1, scratchIds, 0)
        val texId = scratchIds[0]
        if (texId == 0) return 0

        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)

        if (GLES20.glGetError() != GLES20.GL_NO_ERROR) {
            scratchIds[0] = texId
            GLES20.glDeleteTextures(1, scratchIds, 0)
            bitmapTexIds[slot] = 0
            return 0
        }

        bitmapKeys[slot] = key
        bitmapTexIds[slot] = texId
        bitmapAspects[slot] = if (bitmap.height > 0) {
            (bitmap.width.toFloat() / bitmap.height.toFloat()).coerceIn(0.2f, 10f)
        } else {
            1f
        }
        bitmapLastUsed[slot] = ++bitmapUseSeq
        return texId
    }

    /**
     * Returns a reusable RGBA8 2D texture sized for dynamic scrub/playback scaling,
     * reallocating storage only if dimensions actually changed.
     */
    fun obtainScaledRenderTarget(width: Int, height: Int, slotKey: Int = 0): Int {
        val packedSize = (width.toLong() shl 32) or (height.toLong() and 0xFFFFFFFFL)
        val mapKey = packedSize xor (slotKey.toLong() shl 48)
        fboTextures[mapKey]?.let { return it }

        // Evict stale resolutions when pool exceeds 4 entries to cap GPU memory on 2-3GB RAM devices.
        if (fboTextures.size >= 4) {
            val iterator = fboTextures.entries.iterator()
            if (iterator.hasNext()) {
                val evicted = iterator.next()
                scratchIds[0] = evicted.value
                GLES20.glDeleteTextures(1, scratchIds, 0)
                iterator.remove()
            }
        }

        while (GLES20.glGetError() != GLES20.GL_NO_ERROR) Unit

        GLES20.glGenTextures(1, scratchIds, 0)
        val texId = scratchIds[0]
        if (texId == 0) return 0

        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glTexImage2D(
            GLES20.GL_TEXTURE_2D,
            0,
            GLES20.GL_RGBA,
            width.coerceAtLeast(1),
            height.coerceAtLeast(1),
            0,
            GLES20.GL_RGBA,
            GLES20.GL_UNSIGNED_BYTE,
            null,
        )
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
        if (GLES20.glGetError() != GLES20.GL_NO_ERROR) {
            scratchIds[0] = texId
            GLES20.glDeleteTextures(1, scratchIds, 0)
            return 0
        }
        fboTextures[mapKey] = texId
        return texId
    }

    fun releaseAll() {
        for (id in oesTextures) {
            scratchIds[0] = id
            GLES20.glDeleteTextures(1, scratchIds, 0)
        }
        oesTextures.clear()

        for (i in 0 until bitmapCount) {
            if (bitmapTexIds[i] != 0) {
                scratchIds[0] = bitmapTexIds[i]
                GLES20.glDeleteTextures(1, scratchIds, 0)
                bitmapTexIds[i] = 0
            }
        }
        bitmapCount = 0

        for (id in fboTextures.values) {
            scratchIds[0] = id
            GLES20.glDeleteTextures(1, scratchIds, 0)
        }
        fboTextures.clear()

        for (id in fbos) {
            scratchIds[0] = id
            GLES20.glDeleteFramebuffers(1, scratchIds, 0)
        }
        fbos.clear()
    }

    private companion object {
        const val MAX_POOL_SIZE = 8
        const val MAX_BITMAP_TEXTURES = 12
    }
}
