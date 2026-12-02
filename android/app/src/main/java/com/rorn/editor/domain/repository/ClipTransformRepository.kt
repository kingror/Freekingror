package com.rorn.editor.domain.repository

import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.TimelineMarker
import kotlinx.coroutines.flow.Flow

/**
 * Clean Architecture boundary separating ViewModel & Preview Engine from Room persistence
 * and lightweight crash-recovery markers.
 */
interface ClipTransformRepository {

    /** Hot stream of active timeline layers sorted back-to-front by zIndex. */
    fun observeProjectLayers(projectId: String): Flow<List<PreviewLayerSpec>>

    /** Hot stream of timestamp markers sorted chronologically. */
    fun observeProjectMarkers(projectId: String): Flow<List<TimelineMarker>>

    /** Hot stream of persisted project editing settings (preset, intensity, loop, ripple). */
    fun observeProjectMetadata(projectId: String): Flow<ProjectEditorMetadata>

    /**
     * Immediate zero-disk-I/O memory cache mutation so 60-120Hz touch drag & pinch
     * stay lock-free and never stall on SQLite writes.
     */
    fun updateTransformTransient(clipId: String, transform: NormalizedTransform)

    /**
     * Immediate zero-disk-I/O in-memory timeline replacement for instant UI response
     * before debounced Room DB persistence commits.
     */
    fun updateProjectLayersTransient(projectId: String, layers: List<PreviewLayerSpec>)

    /**
     * Persists finalized clip transform coordinates to Room DB on IO dispatcher.
     */
    suspend fun persistTransform(clipId: String, transform: NormalizedTransform)

    /**
     * Atomically commits the full clip list + project metadata checkpoint to Room DB.
     */
    suspend fun persistProjectSnapshot(
        projectId: String,
        layers: List<PreviewLayerSpec>,
        metadata: ProjectEditorMetadata,
    )

    suspend fun upsertMarker(marker: TimelineMarker)

    suspend fun deleteMarker(markerId: String)

    /**
     * Lightweight recovery/crash markers written on dirty edit start and cleared upon
     * successful Room transaction commit.
     */
    fun markUnsavedRecoveryMarker(projectId: String, revision: Long, reason: String)

    fun clearUnsavedRecoveryMarker(projectId: String, committedRevision: Long)

    fun hasPendingCrashRecovery(projectId: String): Boolean
}
