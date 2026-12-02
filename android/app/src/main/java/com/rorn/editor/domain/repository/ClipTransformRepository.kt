package com.rorn.editor.domain.repository

import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import kotlinx.coroutines.flow.Flow

/**
 * Clean Architecture boundary separating ViewModel & Preview Engine from Room persistence.
 */
interface ClipTransformRepository {

    /** Hot stream of active timeline layers sorted back-to-front by zIndex. */
    fun observeProjectLayers(projectId: String): Flow<List<PreviewLayerSpec>>

    /**
     * Immediate zero-disk-I/O memory cache mutation so 60-120Hz touch drag & pinch
     * stay lock-free and never stall on SQLite writes.
     */
    fun updateTransformTransient(clipId: String, transform: NormalizedTransform)

    /**
     * Persists finalized clip transform coordinates to Room DB on IO dispatcher.
     */
    suspend fun persistTransform(clipId: String, transform: NormalizedTransform)
}
