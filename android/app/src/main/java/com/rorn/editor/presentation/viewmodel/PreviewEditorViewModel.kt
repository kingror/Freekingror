package com.rorn.editor.presentation.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.CornerHandle
import com.rorn.editor.domain.model.LivePresetOption
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewResolutionTier
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.domain.model.SnapGuideState
import com.rorn.editor.domain.model.StudioPresetCatalog
import com.rorn.editor.domain.repository.ClipTransformRepository
import com.rorn.editor.engine.player.Media3PreviewEngine
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class PreviewEditorUiState(
    val projectId: String = "",
    val projectAspectRatio: Float = 16f / 9f,
    val visibleLayers: List<PreviewLayerSpec> = emptyList(),
    val selectedClipId: String? = null,
    val snapGuides: SnapGuideState = SnapGuideState.NONE,
    val snapEnabled: Boolean = true,
    val isInteracting: Boolean = false,
    val isPlaying: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val resolutionTier: PreviewResolutionTier = PreviewResolutionTier.FULL_HD,
    val previewMaximized: Boolean = false,
    val liveOptionsVisible: Boolean = false,
    val selectedPresetId: String = "none",
    val activeColorGrade: ColorGradeSpec = ColorGradeSpec(),
) {
    val selectedLayer: PreviewLayerSpec?
        get() = visibleLayers.firstOrNull { it.clipId == selectedClipId }
}

/**
 * MVVM ViewModel mediating Compose multi-touch preview gestures, Media3 playback state,
 * dynamic OpenGL resolution tiering, and asynchronous Room DB persistence.
 */
class PreviewEditorViewModel(
    private val projectId: String,
    private val repository: ClipTransformRepository,
    val previewEngine: Media3PreviewEngine,
) : ViewModel() {

    private val selectedClipIdFlow = MutableStateFlow<String?>(null)
    private val snapGuidesFlow = MutableStateFlow(SnapGuideState.NONE)
    private val snapEnabledFlow = MutableStateFlow(true)
    private val isInteractingFlow = MutableStateFlow(false)
    private val aspectRatioFlow = MutableStateFlow(16f / 9f)
    private val previewMaximizedFlow = MutableStateFlow(false)
    private val liveOptionsVisibleFlow = MutableStateFlow(false)
    private val selectedPresetIdFlow = MutableStateFlow("none")

    private var persistJob: Job? = null
    private var activeCornerHandle: CornerHandle? = null
    private var cornerStartX = 0f
    private var cornerStartY = 0f

    private val flagsFlow = combine(
        selectedClipIdFlow,
        snapGuidesFlow,
        snapEnabledFlow,
        isInteractingFlow,
        previewMaximizedFlow,
    ) { selectedId, guides, snap, interacting, maximized ->
        InternalUiFlags(selectedId, guides, snap, interacting, maximized)
    }

    private val lookOverlayFlow = combine(
        liveOptionsVisibleFlow,
        selectedPresetIdFlow,
    ) { visible, presetId ->
        visible to presetId
    }

    val uiState: StateFlow<PreviewEditorUiState> = combine(
        repository.observeProjectLayers(projectId),
        previewEngine.playbackState,
        aspectRatioFlow,
        flagsFlow,
        lookOverlayFlow,
    ) { allLayers, playback, aspectRatio, flags, (looksVisible, presetId) ->
        val posMs = playback.positionMs
        val activeAtPlayhead = allLayers
            .filter { posMs >= it.startMs && posMs <= it.startMs + it.durationMs }
            .sortedBy { it.zIndex }

        val resolvedSelected = flags.selectedClipId
            ?.takeIf { id -> activeAtPlayhead.any { it.clipId == id } }
            ?: activeAtPlayhead.lastOrNull()?.clipId

        val tier = when {
            flags.interacting -> PreviewResolutionTier.INTERACTIVE
            playback.isPlaying -> PreviewResolutionTier.PLAYBACK
            else -> PreviewResolutionTier.FULL_HD
        }

        PreviewEditorUiState(
            projectId = projectId,
            projectAspectRatio = aspectRatio,
            visibleLayers = activeAtPlayhead,
            selectedClipId = resolvedSelected,
            snapGuides = flags.snapGuides,
            snapEnabled = flags.snapEnabled,
            isInteracting = flags.interacting,
            isPlaying = playback.isPlaying,
            positionMs = posMs,
            durationMs = playback.durationMs,
            resolutionTier = tier,
            previewMaximized = flags.previewMaximized,
            liveOptionsVisible = looksVisible,
            selectedPresetId = presetId,
            activeColorGrade = StudioPresetCatalog.findById(presetId).grade,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = PreviewEditorUiState(projectId = projectId),
    )

    fun onTouchDownOnPreview(touchX: Float, touchY: Float, viewport: PreviewViewportFrame) {
        val state = uiState.value
        if (state.isPlaying) {
            previewEngine.setPlayWhenReady(false)
        }

        // 1. Check active selection's 4 corner resize handles first.
        val currentSelected = state.selectedLayer
        if (currentSelected != null) {
            val hitHandle = CoordinateMapper.hitTestCornerHandle(
                touchXPx = touchX,
                touchYPx = touchY,
                transform = currentSelected.transform,
                viewport = viewport,
            )
            if (hitHandle != null) {
                activeCornerHandle = hitHandle
                cornerStartX = touchX
                cornerStartY = touchY
                isInteractingFlow.value = true
                return
            }
        }

        // 2. Otherwise pick topmost clip under touch point.
        activeCornerHandle = null
        val topLayer = CoordinateMapper.hitTestTopLayer(
            touchXPx = touchX,
            touchYPx = touchY,
            layersTopToBottom = state.visibleLayers.asReversed(),
            viewport = viewport,
        )
        if (topLayer != null) {
            selectedClipIdFlow.value = topLayer.clipId
            isInteractingFlow.value = true
        }
    }

    fun onTransformGesture(
        centroidX: Float,
        centroidY: Float,
        panDeltaX: Float,
        panDeltaY: Float,
        zoomFactor: Float,
        viewport: PreviewViewportFrame,
    ) {
        val selected = uiState.value.selectedLayer ?: return
        isInteractingFlow.value = true

        val mutation = if (activeCornerHandle != null) {
            val res = CoordinateMapper.applyCornerResize(
                current = selected.transform,
                pointerXPx = centroidX,
                pointerYPx = centroidY,
                startPointerXPx = cornerStartX,
                startPointerYPx = cornerStartY,
                viewport = viewport,
            )
            cornerStartX = centroidX
            cornerStartY = centroidY
            res
        } else if (zoomFactor != 1f) {
            CoordinateMapper.applyPinchAndPan(
                current = selected.transform,
                zoomFactor = zoomFactor,
                panDeltaXPx = panDeltaX,
                panDeltaYPx = panDeltaY,
                viewport = viewport,
                snapEnabled = snapEnabledFlow.value,
            )
        } else {
            CoordinateMapper.applyDrag(
                current = selected.transform,
                deltaXPx = panDeltaX,
                deltaYPx = panDeltaY,
                viewport = viewport,
                snapEnabled = snapEnabledFlow.value,
            )
        }

        snapGuidesFlow.value = mutation.guides
        repository.updateTransformTransient(selected.clipId, mutation.transform)
    }

    fun onGestureEnd() {
        val selected = uiState.value.selectedLayer
        activeCornerHandle = null
        snapGuidesFlow.value = SnapGuideState.NONE
        isInteractingFlow.value = false

        if (selected != null) {
            persistTransformAsync(selected.clipId, selected.transform)
        }
    }

    fun resetSelectedTransform() {
        val selected = uiState.value.selectedLayer ?: return
        val reset = NormalizedTransform()
        repository.updateTransformTransient(selected.clipId, reset)
        persistTransformAsync(selected.clipId, reset)
    }

    fun toggleSnap() {
        snapEnabledFlow.value = !snapEnabledFlow.value
    }

    fun togglePreviewMaximized() {
        previewMaximizedFlow.value = !previewMaximizedFlow.value
    }

    fun toggleLiveOptionsOverlay() {
        liveOptionsVisibleFlow.value = !liveOptionsVisibleFlow.value
    }

    fun closeLiveOptionsOverlay() {
        liveOptionsVisibleFlow.value = false
    }

    fun selectColorPreset(preset: LivePresetOption) {
        selectedPresetIdFlow.value = preset.id
    }

    fun togglePlayPause() {
        previewEngine.setPlayWhenReady(!uiState.value.isPlaying)
    }

    fun seekTo(positionMs: Long, isInteractiveScrub: Boolean) {
        isInteractingFlow.value = isInteractiveScrub
        previewEngine.seekTo(positionMs, isInteractiveScrub)
    }

    fun setProjectAspectRatio(aspectRatio: Float) {
        aspectRatioFlow.value = aspectRatio.coerceIn(0.4f, 2.5f)
    }

    private fun persistTransformAsync(clipId: String, transform: NormalizedTransform) {
        persistJob?.cancel()
        persistJob = viewModelScope.launch {
            repository.persistTransform(clipId, transform)
        }
    }

    override fun onCleared() {
        previewEngine.release()
        super.onCleared()
    }

    private data class InternalUiFlags(
        val selectedClipId: String?,
        val snapGuides: SnapGuideState,
        val snapEnabled: Boolean,
        val interacting: Boolean,
        val previewMaximized: Boolean,
    )
}
