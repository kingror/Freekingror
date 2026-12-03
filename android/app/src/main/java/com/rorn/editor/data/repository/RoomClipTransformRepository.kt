package com.rorn.editor.data.repository

import androidx.room.withTransaction
import com.rorn.editor.data.local.ClipDao
import com.rorn.editor.data.local.ClipEntity
import com.rorn.editor.data.local.CrashRecoveryMarkerStore
import com.rorn.editor.data.local.FrameSnapshotEntity
import com.rorn.editor.data.local.MarkerDao
import com.rorn.editor.data.local.ProjectMetaDao
import com.rorn.editor.data.local.ProjectMetaEntity
import com.rorn.editor.data.local.RornEditorDatabase
import com.rorn.editor.data.local.SnapshotDao
import com.rorn.editor.data.local.TimelineMarkerEntity
import com.rorn.editor.domain.model.FrameSnapshot
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.domain.repository.ClipTransformRepository
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

/**
 * Dual-tier repository keeping allocation-free in-memory overrides for 60-120Hz touch scrubbing
 * and instant timeline mutations while committing finalized snapshots atomically to Room DB.
 */
class RoomClipTransformRepository(
    private val database: RornEditorDatabase,
    private val recoveryStore: CrashRecoveryMarkerStore,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : ClipTransformRepository {

    private val clipDao: ClipDao = database.clipDao()
    private val markerDao: MarkerDao = database.markerDao()
    private val snapshotDao: SnapshotDao = database.snapshotDao()
    private val projectMetaDao: ProjectMetaDao = database.projectMetaDao()

    private val transientTransforms = ConcurrentHashMap<String, NormalizedTransform>()
    private val transientProjectLayers = ConcurrentHashMap<String, List<PreviewLayerSpec>>()
    private val transientProjectMarkers = ConcurrentHashMap<String, List<TimelineMarker>>()
    private val transientProjectSnapshots = ConcurrentHashMap<String, List<FrameSnapshot>>()
    private val transientRevision = MutableStateFlow(0L)

    override fun observeProjectLayers(projectId: String): Flow<List<PreviewLayerSpec>> {
        return clipDao.observeByProject(projectId).combine(transientRevision) { entities, _ ->
            val baseLayers = transientProjectLayers[projectId]
                ?: entities.map { it.toDomain() }
            baseLayers.map { layer ->
                val override = transientTransforms[layer.clipId]
                if (override != null) layer.copy(transform = override) else layer
            }
        }
    }

    override fun observeProjectMarkers(projectId: String): Flow<List<TimelineMarker>> {
        return markerDao.observeByProject(projectId).combine(transientRevision) { entities, _ ->
            transientProjectMarkers[projectId] ?: entities.map { it.toDomain() }
        }
    }

    override fun observeProjectSnapshots(projectId: String): Flow<List<FrameSnapshot>> {
        return snapshotDao.observeByProject(projectId).combine(transientRevision) { entities, _ ->
            transientProjectSnapshots[projectId] ?: entities.map { it.toDomain() }
        }
    }

    override fun observeProjectMetadata(projectId: String): Flow<ProjectEditorMetadata> {
        return projectMetaDao.observeByProject(projectId).map { entity ->
            entity?.toDomain() ?: ProjectEditorMetadata(projectId = projectId)
        }
    }

    override fun updateTransformTransient(clipId: String, transform: NormalizedTransform) {
        transientTransforms[clipId] = transform
        transientRevision.value = transientRevision.value + 1L
    }

    override fun updateProjectLayersTransient(projectId: String, layers: List<PreviewLayerSpec>) {
        transientProjectLayers[projectId] = layers
        for (layer in layers) {
            transientTransforms.remove(layer.clipId)
        }
        transientRevision.value = transientRevision.value + 1L
    }

    override fun updateProjectMarkersTransient(projectId: String, markers: List<TimelineMarker>) {
        transientProjectMarkers[projectId] = markers
        transientRevision.value = transientRevision.value + 1L
    }

    override fun updateProjectSnapshotsTransient(projectId: String, snapshots: List<FrameSnapshot>) {
        transientProjectSnapshots[projectId] = snapshots
        transientRevision.value = transientRevision.value + 1L
    }

    override suspend fun persistTransform(clipId: String, transform: NormalizedTransform) {
        transientTransforms[clipId] = transform
        withContext(ioDispatcher) {
            clipDao.updateTransform(
                clipId = clipId,
                x = transform.x,
                y = transform.y,
                uniformScale = transform.uniformScale,
                scaleX = transform.scaleX,
                scaleY = transform.scaleY,
                aspectLocked = transform.aspectLocked,
                rotationDeg = transform.rotationDeg,
                opacity = transform.opacity,
            )
        }
        transientTransforms.remove(clipId)
        transientRevision.value = transientRevision.value + 1L
    }

    override suspend fun persistProjectSnapshot(
        projectId: String,
        layers: List<PreviewLayerSpec>,
        metadata: ProjectEditorMetadata,
        markers: List<TimelineMarker>?,
        snapshots: List<FrameSnapshot>?,
    ) {
        withContext(ioDispatcher) {
            database.withTransaction {
                val mergedLayers = layers.map { layer ->
                    val tf = transientTransforms[layer.clipId] ?: layer.transform
                    ClipEntity.fromDomain(projectId, layer.copy(transform = tf))
                }
                clipDao.replaceProjectClips(projectId, mergedLayers)
                if (markers != null) {
                    markerDao.replaceProjectMarkers(
                        projectId = projectId,
                        markers = markers.map { TimelineMarkerEntity.fromDomain(it) },
                    )
                }
                if (snapshots != null) {
                    snapshotDao.replaceProjectSnapshots(
                        projectId = projectId,
                        snapshots = snapshots.map { FrameSnapshotEntity.fromDomain(it) },
                    )
                }
                projectMetaDao.upsert(ProjectMetaEntity.fromDomain(metadata))
            }
        }
        transientProjectLayers.remove(projectId)
        transientProjectMarkers.remove(projectId)
        transientProjectSnapshots.remove(projectId)
        for (layer in layers) {
            transientTransforms.remove(layer.clipId)
        }
        transientRevision.value = transientRevision.value + 1L
    }

    override suspend fun upsertMarker(marker: TimelineMarker) {
        transientProjectMarkers.remove(marker.projectId)
        withContext(ioDispatcher) {
            markerDao.upsert(TimelineMarkerEntity.fromDomain(marker))
        }
    }

    override suspend fun deleteMarker(markerId: String) {
        withContext(ioDispatcher) {
            markerDao.deleteById(markerId)
        }
    }

    override fun markUnsavedRecoveryMarker(projectId: String, revision: Long, reason: String) {
        recoveryStore.markDirty(projectId, revision, reason)
    }

    override fun clearUnsavedRecoveryMarker(projectId: String, committedRevision: Long) {
        recoveryStore.markClean(projectId, committedRevision)
    }

    override fun hasPendingCrashRecovery(projectId: String): Boolean {
        return recoveryStore.hasPendingCrashRecovery(projectId)
    }
}
