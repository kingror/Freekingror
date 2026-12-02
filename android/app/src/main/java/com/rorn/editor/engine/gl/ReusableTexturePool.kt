package com.rorn.editor.engine.gl

import android.opengl.GLES11Ext
import android.opengl.GLES20

/**
 * Reuses OpenGL ES external OES video textures and offscreen scratch 2D textures / FBOs
 * across scrub resolution changes and layer switches, avoiding per-frame VRAM/GC churn on
 * low-memory Android devices.
 *
 * Must be called exclusively on the GLRenderer thread.
 */
class ReusableTexturePool {

    private val oesTextures = ArrayList<Int>(MAX_POOL_SIZE)
    private val fboTextures = HashMap<Long, Int>(4)
    private val fbos = ArrayList<Int>(4)
    private val scratchIds = IntArray(1)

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

        GLES20.glGenTextures(1, scratchIds, 0)
        val texId = scratchIds[0]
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
        fboTextures[mapKey] = texId
        return texId
    }

    fun releaseAll() {
        for (id in oesTextures) {
            scratchIds[0] = id
            GLES20.glDeleteTextures(1, scratchIds, 0)
        }
        oesTextures.clear()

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
    }
}
