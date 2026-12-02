package com.rorn.editor.data.repository

import com.rorn.editor.data.local.ClipDao
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.repository.ClipTransformRepository
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

/**
 * Dual-tier repository keeping an allocation-free in-memory override map for
 * 60-120Hz touch scrubbing while persisting finalized transforms safely via Room on IO.
 */
class RoomClipTransformRepository(
    private val clipDao: ClipDao,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : ClipTransformRepository {

    private val transientOverrides = ConcurrentHashMap<String, NormalizedTransform>()
    private val transientRevision = MutableStateFlow(0L)

    override fun observeProjectLayers(projectId: String): Flow<List<PreviewLayerSpec>> {
        return clipDao.observeByProject(projectId).combine(transientRevision) { entities, _ ->
            entities.map { entity ->
                val domain = entity.toDomain()
                val override = transientOverrides[domain.clipId]
                if (override != null) domain.copy(transform = override) else domain
            }
        }
    }

    override fun updateTransformTransient(clipId: String, transform: NormalizedTransform) {
        transientOverrides[clipId] = transform
        transientRevision.value = transientRevision.value + 1L
    }

    override suspend fun persistTransform(clipId: String, transform: NormalizedTransform) {
        transientOverrides[clipId] = transform
        withContext(ioDispatcher) {
            clipDao.updateTransform(
                clipId = clipId,
                x = transform.x,
                y = transform.y,
                scale = transform.scale,
                rotationDeg = transform.rotationDeg,
                opacity = transform.opacity,
            )
        }
        transientOverrides.remove(clipId)
        transientRevision.value = transientRevision.value + 1L
    }
}
