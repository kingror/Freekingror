package com.rorn.editor.presentation.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rorn.editor.data.export.Media3TransformerExporter
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.math.TimelineEditEngine
import com.rorn.editor.domain.model.AutoSaveStatus
import com.rorn.editor.domain.model.AutoSaveTimingConfig
import com.rorn.editor.domain.model.AutoSaveUiState
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.CornerHandle
import com.rorn.editor.domain.model.EditUrgency
import com.rorn.editor.domain.model.ExportJobState
import com.rorn.editor.domain.model.ExportPresetCatalog
import com.rorn.editor.domain.model.ExportPresetProfile
import com.rorn.editor.domain.model.ExportProfileId
import com.rorn.editor.domain.model.LivePresetOption
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PresetFilterCategory
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewResolutionTier
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.ProjectSnapshotFingerprint
import com.rorn.editor.domain.model.SnapGuideState
import com.rorn.editor.domain.model.StudioPresetCatalog
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.domain.repository.ClipTransformRepository
import com.rorn.editor.domain.usecase.ChangeDrivenAutoSaveUseCase
import com.rorn.editor.engine.player.Media3PreviewEngine
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File

data class PreviewEditorUiState(
    val projectId: String = "",
    val projectAspectRatio: Float = 16f / 9f,
    val allLayers: List<PreviewLayerSpec> = emptyList(),
    val visibleLayers: List<PreviewLayerSpec> = emptyList(),
    val selectedClipId: String? = null,
    val snapGuides: SnapGuideState = SnapGuideState.NONE,
    val snapEnabled: Boolean = true,
    val isInteracting: Boolean = false,
    val isTransformGuidesVisible: Boolean = false,
    val nudgePadVisible: Boolean = false,
    val isPlaying: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val resolutionTier: PreviewResolutionTier = PreviewResolutionTier.FULL_HD,
    val previewMaximized: Boolean = false,
    val liveOptionsVisible: Boolean = false,
    val selectedCategory: PresetFilterCategory = PresetFilterCategory.ALL,
    val filteredPresets: List<LivePresetOption> = StudioPresetCatalog.PRESETS,
    val selectedPresetId: String = "none",
    val presetIntensity: Float = 1f,
    val isBypassingGrade: Boolean = false,
    val activeColorGrade: ColorGradeSpec = ColorGradeSpec.ORIGINAL,
    val autoSaveState: AutoSaveUiState = AutoSaveUiState(),
    val hasPendingCrashRecovery: Boolean = false,
    val markers: List<TimelineMarker> = emptyList(),
    val rippleModeEnabled: Boolean = true,
    val loopRegion: LoopRegion = LoopRegion(),
    val exportOverlayVisible: Boolean = false,
    val selectedExportProfile: ExportPresetProfile = ExportPresetCatalog.findById(ExportProfileId.BALANCED_1080P),
    val exportJobState: ExportJobState = ExportJobState.Idle,
) {
    val selectedLayer: PreviewLayerSpec?
        get() = visibleLayers.firstOrNull { it.clipId == selectedClipId }
            ?: allLayers.firstOrNull { it.clipId == selectedClipId }

    val isAspectRatioLocked: Boolean
        get() = selectedLayer?.transform?.aspectLocked ?: true

    val autoSaveStatus: AutoSaveStatus
        get() = autoSaveState.status
}

/**
 * MVVM ViewModel mediating Compose multi-touch preview gestures, Media3 playback & export,
 * dynamic OpenGL resolution tiering, offline timeline editing, and change-driven Room auto-save.
 */
class PreviewEditorViewModel(
    private val projectId: String,
    private val repository: ClipTransformRepository,
    val previewEngine: Media3PreviewEngine,
    private val exporter: Media3TransformerExporter,
    autoSaveConfig: AutoSaveTimingConfig = AutoSaveTimingConfig(),
) : ViewModel() {

    private val selectedClipIdFlow = MutableStateFlow<String?>(null)
    private val snapGuidesFlow = MutableStateFlow(SnapGuideState.NONE)
    private val snapEnabledFlow = MutableStateFlow(true)
    private val isInteractingFlow = MutableStateFlow(false)
    private val nudgeGuidesPulseFlow = MutableStateFlow(false)
    private val nudgePadVisibleFlow = MutableStateFlow(false)
    private val aspectRatioFlow = MutableStateFlow(16f / 9f)
    private val previewMaximizedFlow = MutableStateFlow(false)

    private val liveOptionsVisibleFlow = MutableStateFlow(false)
    private val selectedCategoryFlow = MutableStateFlow(PresetFilterCategory.ALL)
    private val selectedPresetIdFlow = MutableStateFlow("none")
    private val presetIntensityFlow = MutableStateFlow(1f)
    private val bypassHoldFlow = MutableStateFlow(false)

    private val rippleModeEnabledFlow = MutableStateFlow(true)
    private val loopRegionFlow = MutableStateFlow(LoopRegion())
    private val crashRecoveryBannerFlow = MutableStateFlow(repository.hasPendingCrashRecovery(projectId))

    private val exportOverlayVisibleFlow = MutableStateFlow(false)
    private val selectedExportProfileIdFlow = MutableStateFlow(ExportProfileId.BALANCED_1080P)

    private val allLayersLatest = MutableStateFlow<List<PreviewLayerSpec>>(emptyList())
    private val markersLatest = MutableStateFlow<List<TimelineMarker>>(emptyList())

    private var nudgeFadeJob: Job? = null
    private var activeCornerHandle: CornerHandle? = null
    private var cornerStartX = 0f
    private var cornerStartY = 0f

    private val autoSaveUseCase = ChangeDrivenAutoSaveUseCase(
        projectId = projectId,
        repository = repository,
        uiScope = viewModelScope,
        config = autoSaveConfig,
        commitSnapshot = { committedRevision ->
            val metadata = ProjectEditorMetadata(
                projectId = projectId,
                selectedPresetId = selectedPresetIdFlow.value,
                presetIntensity = presetIntensityFlow.value,
                rippleModeEnabled = rippleModeEnabledFlow.value,
                loopRegion = loopRegionFlow.value,
                lastSavedRevision = committedRevision,
                lastSavedAtMs = System.currentTimeMillis(),
            )
            repository.persistProjectSnapshot(
                projectId = projectId,
                layers = allLayersLatest.value,
                metadata = metadata,
            )
        },
    )

    val autoSaveState: StateFlow<AutoSaveUiState> = autoSaveUseCase.state

    private val gestureFlagsFlow = combine(
        selectedClipIdFlow,
        snapGuidesFlow,
        snapEnabledFlow,
        isInteractingFlow,
        nudgeGuidesPulseFlow,
    ) { selectedId, guides, snap, interacting, nudgePulse ->
        GestureUiFlags(selectedId, guides, snap, interacting, nudgePulse)
    }

    private val lookStateFlow = combine(
        liveOptionsVisibleFlow,
        selectedCategoryFlow,
        selectedPresetIdFlow,
        presetIntensityFlow,
        bypassHoldFlow,
    ) { visible, category, presetId, intensity, bypassing ->
        LookUiState(visible, category, presetId, intensity, bypassing)
    }

    private val offlineToolsFlow = combine(
        rippleModeEnabledFlow,
        loopRegionFlow,
        nudgePadVisibleFlow,
        previewMaximizedFlow,
        crashRecoveryBannerFlow,
    ) { ripple, loop, nudgePad, maximized, crashRecovery ->
        OfflineToolFlags(ripple, loop, nudgePad, maximized, crashRecovery)
    }

    private val exportFlow = combine(
        exportOverlayVisibleFlow,
        selectedExportProfileIdFlow,
        exporter.exportState,
    ) { visible, profileId, jobState ->
        Triple(visible, ExportPresetCatalog.findById(profileId), jobState)
    }

    private val metaAndMarkersFlow = combine(
        repository.observeProjectMarkers(projectId),
        autoSaveUseCase.state,
        offlineToolsFlow,
        exportFlow,
    ) { markers, saveUiState, offlineTools, exportTuple ->
        markersLatest.value = markers
        MetaBundle(markers, saveUiState, offlineTools, exportTuple)
    }

    val uiState: StateFlow<PreviewEditorUiState> = combine(
        repository.observeProjectLayers(projectId),
        previewEngine.playbackState,
        aspectRatioFlow,
        gestureFlagsFlow,
        lookStateFlow,
        metaAndMarkersFlow,
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        val allLayers = values[0] as List<PreviewLayerSpec>
        val playback = values[1] as com.rorn.editor.engine.player.PlaybackUiSnapshot
        val aspectRatio = values[2] as Float
        val gestureFlags = values[3] as GestureUiFlags
        val lookState = values[4] as LookUiState
        val metaBundle = values[5] as MetaBundle

        allLayersLatest.value = allLayers

        val posMs = playback.positionMs
        val activeAtPlayhead = allLayers
            .filter { posMs >= it.startMs && posMs <= it.endMs }
            .sortedBy { it.zIndex }

        val resolvedSelected = gestureFlags.selectedClipId
            ?.takeIf { id -> allLayers.any { it.clipId == id } }
            ?: activeAtPlayhead.lastOrNull()?.clipId
            ?: allLayers.firstOrNull()?.clipId

        val tier = when {
            gestureFlags.interacting -> PreviewResolutionTier.INTERACTIVE
            playback.isPlaying -> PreviewResolutionTier.PLAYBACK
            else -> PreviewResolutionTier.FULL_HD
        }

        val activePreset = StudioPresetCatalog.findById(lookState.selectedPresetId)
        val effectiveGrade = if (lookState.isBypassing) {
            ColorGradeSpec.ORIGINAL
        } else {
            activePreset.grade.scaledByIntensity(lookState.presetIntensity)
        }

        val timelineDurationMs = maxOf(
            playback.durationMs,
            TimelineEditEngine.totalTimelineDurationMs(allLayers),
        )

        PreviewEditorUiState(
            projectId = projectId,
            projectAspectRatio = aspectRatio,
            allLayers = allLayers,
            visibleLayers = activeAtPlayhead,
            selectedClipId = resolvedSelected,
            snapGuides = gestureFlags.snapGuides,
            snapEnabled = gestureFlags.snapEnabled,
            isInteracting = gestureFlags.interacting,
            isTransformGuidesVisible = gestureFlags.interacting || gestureFlags.nudgePulse,
            nudgePadVisible = metaBundle.offlineTools.nudgePadVisible,
            isPlaying = playback.isPlaying,
            positionMs = posMs,
            durationMs = timelineDurationMs,
            resolutionTier = tier,
            previewMaximized = metaBundle.offlineTools.previewMaximized,
            liveOptionsVisible = lookState.visible,
            selectedCategory = lookState.category,
            filteredPresets = StudioPresetCatalog.filterByCategory(lookState.category),
            selectedPresetId = lookState.selectedPresetId,
            presetIntensity = lookState.presetIntensity,
            isBypassingGrade = lookState.isBypassing,
            activeColorGrade = effectiveGrade,
            autoSaveState = metaBundle.saveUiState,
            hasPendingCrashRecovery = metaBundle.offlineTools.crashRecoveryPending,
            markers = metaBundle.markers,
            rippleModeEnabled = metaBundle.offlineTools.rippleEnabled,
            loopRegion = metaBundle.offlineTools.loopRegion,
            exportOverlayVisible = metaBundle.exportTuple.first,
            selectedExportProfile = metaBundle.exportTuple.second,
            exportJobState = metaBundle.exportTuple.third,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = PreviewEditorUiState(projectId = projectId),
    )

    init {
        viewModelScope.launch {
            val savedMeta = repository.observeProjectMetadata(projectId).first()
            val initialLayers = repository.observeProjectLayers(projectId).first()
            val initialMarkers = repository.observeProjectMarkers(projectId).first()

            allLayersLatest.value = initialLayers
            markersLatest.value = initialMarkers

            if (!autoSaveUseCase.hasUnsavedChanges()) {
                selectedPresetIdFlow.value = savedMeta.selectedPresetId
                presetIntensityFlow.value = savedMeta.presetIntensity
                rippleModeEnabledFlow.value = savedMeta.rippleModeEnabled
                loopRegionFlow.value = savedMeta.loopRegion
                previewEngine.updateLoopRegion(savedMeta.loopRegion)

                val baselineFingerprint = ProjectSnapshotFingerprint.compute(
                    layers = initialLayers,
                    markers = initialMarkers,
                    selectedPresetId = savedMeta.selectedPresetId,
                    presetIntensity = savedMeta.presetIntensity,
                    rippleModeEnabled = savedMeta.rippleModeEnabled,
                    loopRegion = savedMeta.loopRegion,
                )
                autoSaveUseCase.seedInitialBaselineIfUnset(
                    baselineFingerprint = baselineFingerprint,
                    lastSavedAtMs = savedMeta.lastSavedAtMs.takeIf { it > 0L },
                )
            }
        }
    }

    // -------------------------------------------------------------------------
    // Change-Driven Auto-Save Helpers & Lifecycle Controls
    // -------------------------------------------------------------------------

    private fun computeCurrentFingerprint(
        layers: List<PreviewLayerSpec> = allLayersLatest.value,
        markers: List<TimelineMarker> = markersLatest.value,
    ): Long = ProjectSnapshotFingerprint.compute(
        layers = layers,
        markers = markers,
        selectedPresetId = selectedPresetIdFlow.value,
        presetIntensity = presetIntensityFlow.value,
        rippleModeEnabled = rippleModeEnabledFlow.value,
        loopRegion = loopRegionFlow.value,
    )

    private fun applyTransformMutation(
        clipId: String,
        transform: NormalizedTransform,
        urgency: EditUrgency,
        reason: String,
    ) {
        val updatedLayers = allLayersLatest.value.map { layer ->
            if (layer.clipId == clipId) layer.copy(transform = transform) else layer
        }
        allLayersLatest.value = updatedLayers
        repository.updateTransformTransient(clipId, transform)
        autoSaveUseCase.notifyProjectChanged(
            newFingerprint = computeCurrentFingerprint(layers = updatedLayers),
            urgency = urgency,
            reason = reason,
        )
    }

    private fun notifyProjectMutation(urgency: EditUrgency, reason: String) {
        autoSaveUseCase.notifyProjectChanged(
            newFingerprint = computeCurrentFingerprint(),
            urgency = urgency,
            reason = reason,
        )
    }

    /**
     * Call from `Lifecycle.Event.ON_STOP` or screen disposal to flush pending changes
     * cleanly off the main thread when the user backgrounds or exits the editor.
     */
    fun onLifecycleBackgrounded() {
        autoSaveUseCase.flushOnLifecycleExit()
    }

    // -------------------------------------------------------------------------
    // 1. Preview Touch Transform Upgrades
    // -------------------------------------------------------------------------

    fun onTouchDownOnPreview(touchX: Float, touchY: Float, viewport: PreviewViewportFrame) {
        val state = uiState.value
        if (state.isPlaying) {
            previewEngine.setPlayWhenReady(false)
        }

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
        applyTransformMutation(
            clipId = selected.clipId,
            transform = mutation.transform,
            urgency = EditUrgency.CONTINUOUS,
            reason = "preview_gesture",
        )
    }

    fun onGestureEnd() {
        activeCornerHandle = null
        snapGuidesFlow.value = SnapGuideState.NONE
        isInteractingFlow.value = false
    }

    fun onDoubleTapReset(touchX: Float, touchY: Float, viewport: PreviewViewportFrame) {
        val state = uiState.value
        val tappedLayer = CoordinateMapper.hitTestTopLayer(
            touchXPx = touchX,
            touchYPx = touchY,
            layersTopToBottom = state.visibleLayers.asReversed(),
            viewport = viewport,
        ) ?: state.selectedLayer ?: return

        selectedClipIdFlow.value = tappedLayer.clipId
        val reset = CoordinateMapper.resetToCenter(tappedLayer.transform)
        snapGuidesFlow.value = SnapGuideState(centerX = true, centerY = true)
        pulseNudgeGuides()
        applyTransformMutation(
            clipId = tappedLayer.clipId,
            transform = reset,
            urgency = EditUrgency.MAJOR,
            reason = "double_tap_reset",
        )
    }

    fun resetSelectedTransform() {
        val selected = uiState.value.selectedLayer ?: return
        val reset = CoordinateMapper.resetToCenter(selected.transform)
        snapGuidesFlow.value = SnapGuideState(centerX = true, centerY = true)
        pulseNudgeGuides()
        applyTransformMutation(
            clipId = selected.clipId,
            transform = reset,
            urgency = EditUrgency.MAJOR,
            reason = "reset_transform",
        )
    }

    fun nudgeSelectedTransform(
        deltaNormX: Float = 0f,
        deltaNormY: Float = 0f,
        deltaScale: Float = 0f,
    ) {
        val selected = uiState.value.selectedLayer ?: return
        val mutation = CoordinateMapper.applyMicroNudge(
            current = selected.transform,
            deltaNormX = deltaNormX,
            deltaNormY = deltaNormY,
            deltaScale = deltaScale,
            snapEnabled = snapEnabledFlow.value,
        )
        snapGuidesFlow.value = mutation.guides
        pulseNudgeGuides()
        applyTransformMutation(
            clipId = selected.clipId,
            transform = mutation.transform,
            urgency = EditUrgency.CONTINUOUS,
            reason = "micro_nudge",
        )
    }

    fun toggleAspectRatioLock() {
        val selected = uiState.value.selectedLayer ?: return
        val nextLocked = !selected.transform.aspectLocked
        val nextTransform = selected.transform.copy(aspectLocked = nextLocked)
        pulseNudgeGuides()
        applyTransformMutation(
            clipId = selected.clipId,
            transform = nextTransform,
            urgency = EditUrgency.MAJOR,
            reason = "aspect_lock_toggle",
        )
    }

    fun toggleNudgePad() {
        nudgePadVisibleFlow.value = !nudgePadVisibleFlow.value
    }

    private fun pulseNudgeGuides() {
        nudgeGuidesPulseFlow.value = true
        nudgeFadeJob?.cancel()
        nudgeFadeJob = viewModelScope.launch {
            delay(650L)
            nudgeGuidesPulseFlow.value = false
            if (!isInteractingFlow.value) {
                snapGuidesFlow.value = SnapGuideState.NONE
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. Transparent Live-Preview Options Grid Upgrades
    // -------------------------------------------------------------------------

    fun toggleLiveOptionsOverlay() {
        liveOptionsVisibleFlow.value = !liveOptionsVisibleFlow.value
    }

    fun closeLiveOptionsOverlay() {
        bypassHoldFlow.value = false
        liveOptionsVisibleFlow.value = false
    }

    fun selectPresetCategory(category: PresetFilterCategory) {
        selectedCategoryFlow.value = category
    }

    fun selectColorPreset(preset: LivePresetOption) {
        selectedPresetIdFlow.value = preset.id
        if (preset.id != "none" && presetIntensityFlow.value <= 0.02f) {
            presetIntensityFlow.value = 1f
        }
        notifyProjectMutation(EditUrgency.MAJOR, "preset_select")
    }

    fun updatePresetIntensity(intensity: Float) {
        presetIntensityFlow.value = intensity.coerceIn(0f, 1f)
        notifyProjectMutation(EditUrgency.CONTINUOUS, "preset_intensity")
    }

    fun setHoldBypass(bypassing: Boolean) {
        bypassHoldFlow.value = bypassing
    }

    // -------------------------------------------------------------------------
    // 3. Offline Timeline & Recovery Upgrades
    // -------------------------------------------------------------------------

    fun dismissRecoveryNotice() {
        crashRecoveryBannerFlow.value = false
    }

    fun dropBeatMarkerAtPlayhead() {
        val state = uiState.value
        val marker = TimelineEditEngine.createMarkerAtPlayhead(
            projectId = projectId,
            timestampMs = state.positionMs,
            existingCount = state.markers.size,
        )
        val updatedMarkers = (markersLatest.value + marker).sortedBy { it.timestampMs }
        markersLatest.value = updatedMarkers
        viewModelScope.launch {
            repository.upsertMarker(marker)
        }
        notifyProjectMutation(EditUrgency.MAJOR, "marker_drop")
    }

    fun deleteMarker(markerId: String) {
        val updatedMarkers = markersLatest.value.filterNot { it.id == markerId }
        markersLatest.value = updatedMarkers
        viewModelScope.launch {
            repository.deleteMarker(markerId)
        }
        notifyProjectMutation(EditUrgency.MAJOR, "marker_delete")
    }

    fun jumpToNextMarker() {
        val state = uiState.value
        val nextMs = TimelineEditEngine.findNextMarkerMs(state.positionMs, state.markers) ?: return
        seekTo(nextMs, isInteractiveScrub = false)
    }

    fun jumpToPreviousMarker() {
        val state = uiState.value
        val prevMs = TimelineEditEngine.findPreviousMarkerMs(state.positionMs, state.markers) ?: return
        seekTo(prevMs, isInteractiveScrub = false)
    }

    fun toggleRippleMode() {
        rippleModeEnabledFlow.value = !rippleModeEnabledFlow.value
        notifyProjectMutation(EditUrgency.MAJOR, "ripple_toggle")
    }

    fun splitSelectedAtPlayhead() {
        val state = uiState.value
        val targetId = state.selectedClipId ?: return
        val updated = TimelineEditEngine.splitClipAtPlayhead(
            clips = state.allLayers,
            clipId = targetId,
            playheadMs = state.positionMs,
        )
        if (updated !== state.allLayers) {
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "split_clip")
        }
    }

    fun deleteSelectedClip() {
        val state = uiState.value
        val targetId = state.selectedClipId ?: return
        val updated = TimelineEditEngine.deleteClip(
            clips = state.allLayers,
            clipId = targetId,
            rippleEnabled = state.rippleModeEnabled,
        )
        if (updated !== state.allLayers) {
            selectedClipIdFlow.value = updated.firstOrNull()?.clipId
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "delete_clip")
        }
    }

    fun trimSelectedStart(deltaMs: Long) {
        val state = uiState.value
        val targetId = state.selectedClipId ?: return
        val updated = TimelineEditEngine.trimClipStart(
            clips = state.allLayers,
            clipId = targetId,
            deltaMs = deltaMs,
            rippleEnabled = state.rippleModeEnabled,
        )
        if (updated !== state.allLayers) {
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "trim_start")
        }
    }

    fun trimSelectedEnd(deltaMs: Long) {
        val state = uiState.value
        val targetId = state.selectedClipId ?: return
        val updated = TimelineEditEngine.trimClipEnd(
            clips = state.allLayers,
            clipId = targetId,
            deltaMs = deltaMs,
            rippleEnabled = state.rippleModeEnabled,
        )
        if (updated !== state.allLayers) {
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "trim_end")
        }
    }

    fun moveSelectedClip(direction: Int) {
        val state = uiState.value
        val targetId = state.selectedClipId ?: return
        val updated = TimelineEditEngine.moveClipIndexOnTrack(
            clips = state.allLayers,
            clipId = targetId,
            direction = direction,
            rippleEnabled = state.rippleModeEnabled,
        )
        if (updated !== state.allLayers) {
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "reorder_clip")
        }
    }

    fun setLoopInAtPlayhead() {
        val pos = uiState.value.positionMs
        val current = loopRegionFlow.value
        val nextOut = if (current.outMs <= pos + LoopRegion.MIN_LOOP_SPAN_MS) {
            maxOf(pos + 2_000L, uiState.value.durationMs.coerceAtLeast(pos + 500L))
        } else {
            current.outMs
        }
        val next = current.copy(inMs = pos, outMs = nextOut, enabled = true)
        updateLoopRegionInternal(next)
    }

    fun setLoopOutAtPlayhead() {
        val pos = uiState.value.positionMs
        val current = loopRegionFlow.value
        val nextIn = if (pos <= current.inMs + LoopRegion.MIN_LOOP_SPAN_MS) {
            (pos - 2_000L).coerceAtLeast(0L)
        } else {
            current.inMs
        }
        val next = current.copy(inMs = nextIn, outMs = pos, enabled = true)
        updateLoopRegionInternal(next)
    }

    fun toggleLoopEnabled() {
        val current = loopRegionFlow.value
        val totalDur = uiState.value.durationMs.coerceAtLeast(1_000L)
        val next = if (!current.isValid) {
            val start = uiState.value.positionMs.coerceIn(0L, (totalDur - 1_000L).coerceAtLeast(0L))
            val end = (start + 3_000L).coerceAtMost(totalDur)
            LoopRegion(inMs = start, outMs = maxOf(end, start + LoopRegion.MIN_LOOP_SPAN_MS), enabled = true)
        } else {
            current.copy(enabled = !current.enabled)
        }
        updateLoopRegionInternal(next)
    }

    fun clearLoopRegion() {
        updateLoopRegionInternal(LoopRegion())
    }

    private fun updateLoopRegionInternal(region: LoopRegion) {
        loopRegionFlow.value = region
        previewEngine.updateLoopRegion(region)
        notifyProjectMutation(EditUrgency.MAJOR, "loop_region")
    }

    // -------------------------------------------------------------------------
    // 4. Export Preset Profiles (Media3 Transformer)
    // -------------------------------------------------------------------------

    fun toggleExportOverlay() {
        exportOverlayVisibleFlow.value = !exportOverlayVisibleFlow.value
    }

    fun closeExportOverlay() {
        exportOverlayVisibleFlow.value = false
    }

    fun selectExportProfile(profileId: ExportProfileId) {
        selectedExportProfileIdFlow.value = profileId
    }

    fun startOfflineExport(outputDir: File) {
        val state = uiState.value
        if (state.isPlaying) {
            previewEngine.setPlayWhenReady(false)
        }
        val profile = state.selectedExportProfile
        val outFile = File(outputDir, "rorn_${projectId}_${profile.id.name.lowercase()}.mp4")
        exporter.startExport(
            projectId = projectId,
            layers = state.allLayers,
            projectAspectRatio = state.projectAspectRatio,
            colorGrade = state.activeColorGrade,
            profile = profile,
            outputFile = outFile,
        )
    }

    fun cancelOfflineExport() {
        exporter.cancelExport()
    }

    fun dismissExportResult() {
        exporter.dismissExportResult()
    }

    // -------------------------------------------------------------------------
    // Transport & Stage Controls
    // -------------------------------------------------------------------------

    fun toggleSnap() {
        snapEnabledFlow.value = !snapEnabledFlow.value
    }

    fun togglePreviewMaximized() {
        previewMaximizedFlow.value = !previewMaximizedFlow.value
    }

    fun togglePlayPause() {
        previewEngine.setPlayWhenReady(!uiState.value.isPlaying)
    }

    fun seekTo(positionMs: Long, isInteractiveScrub: Boolean) {
        isInteractingFlow.value = isInteractiveScrub
        val targetMs = if (!isInteractiveScrub && snapEnabledFlow.value) {
            TimelineEditEngine.snapTimeToNearestMarker(positionMs, uiState.value.markers)
        } else {
            positionMs
        }
        previewEngine.seekTo(targetMs, isInteractiveScrub)
    }

    fun setProjectAspectRatio(aspectRatio: Float) {
        aspectRatioFlow.value = aspectRatio.coerceIn(0.4f, 2.5f)
    }

    fun selectClip(clipId: String) {
        selectedClipIdFlow.value = clipId
    }

    override fun onCleared() {
        autoSaveUseCase.flushOnLifecycleExit()
        autoSaveUseCase.release()
        exporter.cancelExport()
        previewEngine.release()
        super.onCleared()
    }

    private data class GestureUiFlags(
        val selectedClipId: String?,
        val snapGuides: SnapGuideState,
        val snapEnabled: Boolean,
        val interacting: Boolean,
        val nudgePulse: Boolean,
    )

    private data class LookUiState(
        val visible: Boolean,
        val category: PresetFilterCategory,
        val selectedPresetId: String,
        val presetIntensity: Float,
        val isBypassing: Boolean,
    )

    private data class OfflineToolFlags(
        val rippleEnabled: Boolean,
        val loopRegion: LoopRegion,
        val nudgePadVisible: Boolean,
        val previewMaximized: Boolean,
        val crashRecoveryPending: Boolean,
    )

    private data class MetaBundle(
        val markers: List<TimelineMarker>,
        val saveUiState: AutoSaveUiState,
        val offlineTools: OfflineToolFlags,
        val exportTuple: Triple<Boolean, ExportPresetProfile, ExportJobState>,
    )
}
