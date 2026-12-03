package com.rorn.editor.presentation.viewmodel

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rorn.editor.R
import com.rorn.editor.data.export.Media3TransformerExporter
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.data.media.FreezeFrameCaptureService
import com.rorn.editor.data.media.MediaUriValidator
import com.rorn.editor.data.media.ProxyTranscodeManager
import com.rorn.editor.data.media.TextBitmapRasterizer
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.math.TimelineEditEngine
import com.rorn.editor.domain.model.AutoSaveStatus
import com.rorn.editor.domain.model.AutoSaveTimingConfig
import com.rorn.editor.domain.model.AutoSaveUiState
import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.ColorGradeSpec
import com.rorn.editor.domain.model.CornerHandle
import com.rorn.editor.domain.model.EditUrgency
import com.rorn.editor.domain.model.ExportJobState
import com.rorn.editor.domain.model.ExportPresetCatalog
import com.rorn.editor.domain.model.ExportPresetProfile
import com.rorn.editor.domain.model.ExportProfileId
import com.rorn.editor.domain.model.FrameSnapshot
import com.rorn.editor.domain.model.LivePresetOption
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.MissingMediaIssue
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PresetFilterCategory
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.PreviewResolutionTier
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.ProjectSnapshotFingerprint
import com.rorn.editor.domain.model.ProxyMode
import com.rorn.editor.domain.model.SnapGuideState
import com.rorn.editor.domain.model.SplitWipeState
import com.rorn.editor.domain.model.StudioPresetCatalog
import com.rorn.editor.domain.model.TextOverlayStyle
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.domain.repository.ClipTransformRepository
import com.rorn.editor.domain.usecase.ChangeDrivenAutoSaveUseCase
import com.rorn.editor.engine.player.Media3PreviewEngine
import com.rorn.editor.presentation.i18n.RornLocaleController
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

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
    val proxyMode: ProxyMode = ProxyMode.AUTO_DRAFT,
    val isGeneratingProxy: Boolean = false,
    val splitWipe: SplitWipeState = SplitWipeState(),
    val previewMaximized: Boolean = false,
    val liveOptionsVisible: Boolean = false,
    val transitionEditorVisible: Boolean = false,
    val textEditorVisible: Boolean = false,
    val selectedCategory: PresetFilterCategory = PresetFilterCategory.ALL,
    val filteredPresets: List<LivePresetOption> = StudioPresetCatalog.PRESETS,
    val selectedPresetId: String = "none",
    val presetIntensity: Float = 1f,
    val isBypassingGrade: Boolean = false,
    val activeColorGrade: ColorGradeSpec = ColorGradeSpec.ORIGINAL,
    val autoSaveState: AutoSaveUiState = AutoSaveUiState(),
    val hasPendingCrashRecovery: Boolean = false,
    val markers: List<TimelineMarker> = emptyList(),
    val snapshots: List<FrameSnapshot> = emptyList(),
    val rippleModeEnabled: Boolean = true,
    val loopRegion: LoopRegion = LoopRegion(),
    val exportOverlayVisible: Boolean = false,
    val selectedExportProfile: ExportPresetProfile = ExportPresetCatalog.findById(ExportProfileId.BALANCED_1080P),
    val exportJobState: ExportJobState = ExportJobState.Idle,
    val missingMediaIssues: List<MissingMediaIssue> = emptyList(),
    val playbackError: String? = null,
    val renderWarning: String? = null,
) {
    val selectedLayer: PreviewLayerSpec?
        get() = visibleLayers.firstOrNull { it.clipId == selectedClipId }
            ?: allLayers.firstOrNull { it.clipId == selectedClipId }

    val selectedTransition: ClipTransitionSpec
        get() = selectedLayer?.transition ?: ClipTransitionSpec.NONE

    val selectedTextStyle: TextOverlayStyle?
        get() = selectedLayer?.textOverlay

    val isAspectRatioLocked: Boolean
        get() = selectedLayer?.transform?.aspectLocked ?: true

    val autoSaveStatus: AutoSaveStatus
        get() = autoSaveState.status
}

/**
 * MVVM ViewModel mediating Compose multi-touch preview gestures, Media3 playback/proxy routing & export,
 * OpenGL A/B split wipe, frame freeze/snapshot capture, full-cycle transitions, styled text overlays,
 * and strictly change-driven Room auto-save.
 */
class PreviewEditorViewModel(
    private val projectId: String,
    private val repository: ClipTransformRepository,
    val previewEngine: Media3PreviewEngine,
    private val exporter: Media3TransformerExporter,
    private val freezeCaptureService: FreezeFrameCaptureService? = null,
    private val proxyManager: ProxyTranscodeManager? = null,
    private val appContext: Context? = null,
    autoSaveConfig: AutoSaveTimingConfig = AutoSaveTimingConfig(),
) : ViewModel() {

    private val selectedClipIdFlow = MutableStateFlow<String?>(null)
    private val snapGuidesFlow = MutableStateFlow(SnapGuideState.NONE)
    private val snapEnabledFlow = MutableStateFlow(true)
    private val isTransformingPreviewFlow = MutableStateFlow(false)
    private val isScrubbingTimelineFlow = MutableStateFlow(false)
    private val nudgeGuidesPulseFlow = MutableStateFlow(false)
    private val nudgePadVisibleFlow = MutableStateFlow(false)
    private val aspectRatioFlow = MutableStateFlow(16f / 9f)
    private val previewMaximizedFlow = MutableStateFlow(false)

    private val proxyModeFlow = MutableStateFlow(ProxyMode.AUTO_DRAFT)
    private val splitWipeFlow = MutableStateFlow(SplitWipeState())
    private val liveOptionsVisibleFlow = MutableStateFlow(false)
    private val transitionEditorVisibleFlow = MutableStateFlow(false)
    private val textEditorVisibleFlow = MutableStateFlow(false)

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
    private val snapshotsLatest = MutableStateFlow<List<FrameSnapshot>>(emptyList())
    private val fallbackGeneratingProxy = MutableStateFlow(false)
    private val missingMediaIssuesFlow = MutableStateFlow<List<MissingMediaIssue>>(emptyList())
    private val renderWarningFlow = MutableStateFlow<String?>(null)

    @Volatile
    private var baselineSeeded = false
    @Volatile
    private var hadPreBaselineUserMutation = false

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
                proxyMode = proxyModeFlow.value,
                lastSavedRevision = committedRevision,
                lastSavedAtMs = System.currentTimeMillis(),
            )
            repository.persistProjectSnapshot(
                projectId = projectId,
                layers = allLayersLatest.value,
                metadata = metadata,
                markers = markersLatest.value,
                snapshots = snapshotsLatest.value,
            )
        },
    )

    val autoSaveState: StateFlow<AutoSaveUiState> = autoSaveUseCase.state

    private val gestureFlagsFlow = combine(
        selectedClipIdFlow,
        snapGuidesFlow,
        snapEnabledFlow,
        isTransformingPreviewFlow,
        isScrubbingTimelineFlow,
        nudgeGuidesPulseFlow,
    ) { values ->
        GestureUiFlags(
            selectedClipId = values[0] as String?,
            snapGuides = values[1] as SnapGuideState,
            snapEnabled = values[2] as Boolean,
            transformingPreview = values[3] as Boolean,
            scrubbingTimeline = values[4] as Boolean,
            nudgePulse = values[5] as Boolean,
        )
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

    private val studioExtrasFlow = combine(
        proxyModeFlow,
        proxyManager?.isGenerating ?: fallbackGeneratingProxy,
        splitWipeFlow,
        transitionEditorVisibleFlow,
        textEditorVisibleFlow,
    ) { proxyMode, generating, wipe, transVis, textVis ->
        StudioExtrasState(proxyMode, generating, wipe, transVis, textVis)
    }

    private val healthBundleFlow = combine(
        missingMediaIssuesFlow,
        renderWarningFlow,
    ) { missing, warning ->
        HealthBundle(missing, warning)
    }

    private val exportFlow = combine(
        exportOverlayVisibleFlow,
        selectedExportProfileIdFlow,
        exporter.exportState,
        healthBundleFlow,
    ) { visible, profileId, jobState, health ->
        ExportAndHealthBundle(
            exportVisible = visible,
            selectedProfile = ExportPresetCatalog.findById(profileId),
            exportJobState = jobState,
            missingMediaIssues = health.missingMediaIssues,
            renderWarning = health.renderWarning,
        )
    }

    private val metaAndMarkersFlow = combine(
        repository.observeProjectMarkers(projectId),
        repository.observeProjectSnapshots(projectId),
        autoSaveUseCase.state,
        offlineToolsFlow,
        studioExtrasFlow,
        exportFlow,
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        val markers = values[0] as List<TimelineMarker>
        @Suppress("UNCHECKED_CAST")
        val snapshots = values[1] as List<FrameSnapshot>
        val saveUiState = values[2] as AutoSaveUiState
        val offlineTools = values[3] as OfflineToolFlags
        val studioExtras = values[4] as StudioExtrasState
        val exportHealth = values[5] as ExportAndHealthBundle

        markersLatest.value = markers
        snapshotsLatest.value = snapshots
        MetaBundle(markers, snapshots, saveUiState, offlineTools, studioExtras, exportHealth)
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
        val activeAtPlayhead = computeVisibleLayersAt(allLayers, posMs)

        val resolvedSelected = gestureFlags.selectedClipId
            ?.takeIf { id -> allLayers.any { it.clipId == id } }
            ?: activeAtPlayhead.lastOrNull()?.clipId
            ?: allLayers.firstOrNull()?.clipId

        val anyInteractive = gestureFlags.transformingPreview || gestureFlags.scrubbingTimeline
        val proxyMode = metaBundle.studioExtras.proxyMode
        val tier = when {
            proxyMode == ProxyMode.FORCE_PROXY -> PreviewResolutionTier.PROXY_DRAFT
            proxyMode == ProxyMode.AUTO_DRAFT && anyInteractive -> PreviewResolutionTier.PROXY_DRAFT
            anyInteractive -> PreviewResolutionTier.INTERACTIVE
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
            isInteracting = anyInteractive,
            isTransformGuidesVisible = gestureFlags.transformingPreview || gestureFlags.nudgePulse,
            nudgePadVisible = metaBundle.offlineTools.nudgePadVisible,
            isPlaying = playback.isPlaying,
            positionMs = posMs,
            durationMs = timelineDurationMs,
            resolutionTier = tier,
            proxyMode = proxyMode,
            isGeneratingProxy = metaBundle.studioExtras.isGeneratingProxy,
            splitWipe = metaBundle.studioExtras.splitWipe,
            previewMaximized = metaBundle.offlineTools.previewMaximized,
            liveOptionsVisible = lookState.visible,
            transitionEditorVisible = metaBundle.studioExtras.transitionEditorVisible,
            textEditorVisible = metaBundle.studioExtras.textEditorVisible,
            selectedCategory = lookState.category,
            filteredPresets = StudioPresetCatalog.filterByCategory(lookState.category),
            selectedPresetId = lookState.selectedPresetId,
            presetIntensity = lookState.presetIntensity,
            isBypassingGrade = lookState.isBypassing,
            activeColorGrade = effectiveGrade,
            autoSaveState = metaBundle.saveUiState,
            hasPendingCrashRecovery = metaBundle.offlineTools.crashRecoveryPending,
            markers = metaBundle.markers,
            snapshots = metaBundle.snapshots,
            rippleModeEnabled = metaBundle.offlineTools.rippleEnabled,
            loopRegion = metaBundle.offlineTools.loopRegion,
            exportOverlayVisible = metaBundle.exportHealth.exportVisible,
            selectedExportProfile = metaBundle.exportHealth.selectedProfile,
            exportJobState = metaBundle.exportHealth.exportJobState,
            missingMediaIssues = metaBundle.exportHealth.missingMediaIssues,
            playbackError = playback.playbackError,
            renderWarning = metaBundle.exportHealth.renderWarning,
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
            val initialSnapshots = repository.observeProjectSnapshots(projectId).first()

            val baselineFingerprint = ProjectSnapshotFingerprint.compute(
                layers = initialLayers,
                markers = initialMarkers,
                selectedPresetId = savedMeta.selectedPresetId,
                presetIntensity = savedMeta.presetIntensity,
                rippleModeEnabled = savedMeta.rippleModeEnabled,
                loopRegion = savedMeta.loopRegion,
                snapshots = initialSnapshots,
                proxyMode = savedMeta.proxyMode,
            )

            if (!hadPreBaselineUserMutation) {
                allLayersLatest.value = initialLayers
                markersLatest.value = initialMarkers
                snapshotsLatest.value = initialSnapshots
                selectedPresetIdFlow.value = savedMeta.selectedPresetId
                presetIntensityFlow.value = savedMeta.presetIntensity
                rippleModeEnabledFlow.value = savedMeta.rippleModeEnabled
                loopRegionFlow.value = savedMeta.loopRegion
                proxyModeFlow.value = savedMeta.proxyMode
                val issues = validateLayersInternal(initialLayers)
                val unavailableIds = issues.map { it.clipId }.toSet()
                val validLayers = initialLayers.filterNot { it.clipId in unavailableIds }
                previewEngine.syncTimelineClips(
                    layers = initialLayers,
                    proxyMode = savedMeta.proxyMode,
                    unavailableClipIds = unavailableIds,
                )
                previewEngine.updateLoopRegion(savedMeta.loopRegion)
                autoSaveUseCase.seedInitialBaselineIfUnset(
                    baselineFingerprint = baselineFingerprint,
                    lastSavedAtMs = savedMeta.lastSavedAtMs.takeIf { it > 0L },
                )
                baselineSeeded = true
                if (savedMeta.proxyMode != ProxyMode.OFF && validLayers.isNotEmpty()) {
                    ensureMissingProxiesIfNeeded(validLayers)
                }
            } else {
                autoSaveUseCase.seedInitialBaselineIfUnset(
                    baselineFingerprint = baselineFingerprint,
                    lastSavedAtMs = savedMeta.lastSavedAtMs.takeIf { it > 0L },
                )
                baselineSeeded = true
                autoSaveUseCase.notifyProjectChanged(
                    newFingerprint = computeCurrentFingerprint(),
                    urgency = EditUrgency.MAJOR,
                    reason = "pre_baseline_edit",
                )
                revalidateMediaSources()
            }
        }
        viewModelScope.launch {
            previewEngine.playbackState
                .map { it.playbackError }
                .distinctUntilChanged()
                .collect { errorMsg ->
                    if (!errorMsg.isNullOrBlank()) {
                        revalidateMediaSources()
                    }
                }
        }
    }

    // -------------------------------------------------------------------------
    // Synchronous State Resolvers
    // -------------------------------------------------------------------------

    private fun computeVisibleLayersAt(
        layers: List<PreviewLayerSpec>,
        posMs: Long,
    ): List<PreviewLayerSpec> {
        val totalEnd = TimelineEditEngine.totalTimelineDurationMs(layers)
        return layers
            .filter { layer ->
                posMs >= layer.startMs &&
                    (posMs < layer.endMs || (layer.endMs == totalEnd && posMs == totalEnd))
            }
            .sortedBy { it.zIndex }
    }

    private fun currentPositionMsSync(): Long = previewEngine.playbackState.value.positionMs

    private fun resolveSelectedLayerSync(
        layers: List<PreviewLayerSpec> = allLayersLatest.value,
        posMs: Long = currentPositionMsSync(),
    ): PreviewLayerSpec? {
        val explicitId = selectedClipIdFlow.value
        if (explicitId != null) {
            layers.firstOrNull { it.clipId == explicitId }?.let { return it }
        }
        val visible = computeVisibleLayersAt(layers, posMs)
        return visible.lastOrNull() ?: layers.firstOrNull()
    }

    // -------------------------------------------------------------------------
    // Change-Driven Auto-Save Helpers & Lifecycle Controls
    // -------------------------------------------------------------------------

    private fun computeCurrentFingerprint(
        layers: List<PreviewLayerSpec> = allLayersLatest.value,
        markers: List<TimelineMarker> = markersLatest.value,
        snapshots: List<FrameSnapshot> = snapshotsLatest.value,
    ): Long = ProjectSnapshotFingerprint.compute(
        layers = layers,
        markers = markers,
        selectedPresetId = selectedPresetIdFlow.value,
        presetIntensity = presetIntensityFlow.value,
        rippleModeEnabled = rippleModeEnabledFlow.value,
        loopRegion = loopRegionFlow.value,
        snapshots = snapshots,
        proxyMode = proxyModeFlow.value,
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
        notifyOrDeferMutation(
            fingerprint = computeCurrentFingerprint(layers = updatedLayers),
            urgency = urgency,
            reason = reason,
        )
    }

    private fun notifyProjectMutation(urgency: EditUrgency, reason: String) {
        notifyOrDeferMutation(
            fingerprint = computeCurrentFingerprint(),
            urgency = urgency,
            reason = reason,
        )
    }

    private fun notifyOrDeferMutation(fingerprint: Long, urgency: EditUrgency, reason: String) {
        if (!baselineSeeded) {
            hadPreBaselineUserMutation = true
            return
        }
        autoSaveUseCase.notifyProjectChanged(
            newFingerprint = fingerprint,
            urgency = urgency,
            reason = reason,
        )
    }

    fun onLifecycleBackgrounded() {
        autoSaveUseCase.flushOnLifecycleExit()
    }

    // -------------------------------------------------------------------------
    // 1. Preview Touch Transform Controls
    // -------------------------------------------------------------------------

    fun onTouchDownOnPreview(touchX: Float, touchY: Float, viewport: PreviewViewportFrame) {
        val playback = previewEngine.playbackState.value
        if (playback.isPlaying) {
            previewEngine.setPlayWhenReady(false)
        }

        val allLayers = allLayersLatest.value
        val visibleLayers = computeVisibleLayersAt(allLayers, playback.positionMs)
        val currentSelected = resolveSelectedLayerSync(allLayers, playback.positionMs)
        val projectAspect = aspectRatioFlow.value

        if (currentSelected != null) {
            val hitHandle = CoordinateMapper.hitTestCornerHandle(
                touchXPx = touchX,
                touchYPx = touchY,
                transform = currentSelected.transform,
                viewport = viewport,
                projectAspectRatio = projectAspect,
                layerMediaAspectRatio = currentSelected.mediaAspectRatio,
            )
            if (hitHandle != null) {
                activeCornerHandle = hitHandle
                cornerStartX = touchX
                cornerStartY = touchY
                isTransformingPreviewFlow.value = true
                return
            }
        }

        activeCornerHandle = null
        val topLayer = CoordinateMapper.hitTestTopLayer(
            touchXPx = touchX,
            touchYPx = touchY,
            layersTopToBottom = visibleLayers.asReversed(),
            viewport = viewport,
            projectAspectRatio = projectAspect,
        )
        if (topLayer != null) {
            selectedClipIdFlow.value = topLayer.clipId
            isTransformingPreviewFlow.value = true
        }
    }

    fun onTransformGesture(
        centroidX: Float,
        centroidY: Float,
        panDeltaX: Float,
        panDeltaY: Float,
        zoomFactor: Float,
        viewport: PreviewViewportFrame,
        zoomXFactor: Float = zoomFactor,
        zoomYFactor: Float = zoomFactor,
    ) {
        val selected = resolveSelectedLayerSync() ?: return
        isTransformingPreviewFlow.value = true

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
        } else if (zoomFactor != 1f || zoomXFactor != 1f || zoomYFactor != 1f) {
            CoordinateMapper.applyPinchAndPan(
                current = selected.transform,
                zoomFactor = zoomFactor,
                panDeltaXPx = panDeltaX,
                panDeltaYPx = panDeltaY,
                viewport = viewport,
                snapEnabled = snapEnabledFlow.value,
                zoomXFactor = zoomXFactor,
                zoomYFactor = zoomYFactor,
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
        isTransformingPreviewFlow.value = false
    }

    fun onDoubleTapReset(touchX: Float, touchY: Float, viewport: PreviewViewportFrame) {
        val allLayers = allLayersLatest.value
        val posMs = currentPositionMsSync()
        val visibleLayers = computeVisibleLayersAt(allLayers, posMs)
        val tappedLayer = CoordinateMapper.hitTestTopLayer(
            touchXPx = touchX,
            touchYPx = touchY,
            layersTopToBottom = visibleLayers.asReversed(),
            viewport = viewport,
            projectAspectRatio = aspectRatioFlow.value,
        ) ?: resolveSelectedLayerSync(allLayers, posMs) ?: return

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
        val selected = resolveSelectedLayerSync() ?: return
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
        val selected = resolveSelectedLayerSync() ?: return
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
        val selected = resolveSelectedLayerSync() ?: return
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
            if (!isTransformingPreviewFlow.value) {
                snapGuidesFlow.value = SnapGuideState.NONE
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. Proxy / Draft Preview Mode & Instant A/B Split Wipe
    // -------------------------------------------------------------------------

    fun toggleProxyMode() {
        val next = when (proxyModeFlow.value) {
            ProxyMode.AUTO_DRAFT -> ProxyMode.FORCE_PROXY
            ProxyMode.FORCE_PROXY -> ProxyMode.OFF
            ProxyMode.OFF -> ProxyMode.AUTO_DRAFT
        }
        proxyModeFlow.value = next
        val unavailableIds = missingMediaIssuesFlow.value.map { it.clipId }.toSet()
        previewEngine.syncTimelineClips(
            layers = allLayersLatest.value,
            proxyMode = next,
            unavailableClipIds = unavailableIds,
        )
        if (next != ProxyMode.OFF) {
            ensureMissingProxiesIfNeeded(allLayersLatest.value.filterNot { it.clipId in unavailableIds })
        }
        notifyProjectMutation(EditUrgency.MAJOR, "proxy_mode_toggle")
    }

    private fun ensureMissingProxiesIfNeeded(layers: List<PreviewLayerSpec>) {
        val manager = proxyManager ?: return
        val pendingSources = layers
            .asSequence()
            .filter { !it.isOverlay && !it.isFreezeFrame && it.mediaUri.isNotBlank() && it.proxyUri.isNullOrBlank() }
            .map { it.mediaUri }
            .distinct()
            .toList()

        for (srcUri in pendingSources) {
            manager.ensureProxyAsync(srcUri) { readySrc, readyProxy ->
                viewModelScope.launch {
                    val updated = allLayersLatest.value.map { layer ->
                        if (layer.mediaUri == readySrc && layer.proxyUri != readyProxy) {
                            layer.copy(proxyUri = readyProxy)
                        } else {
                            layer
                        }
                    }
                    if (updated != allLayersLatest.value) {
                        allLayersLatest.value = updated
                        repository.updateProjectLayersTransient(projectId, updated)
                        previewEngine.syncTimelineClips(
                            layers = updated,
                            proxyMode = proxyModeFlow.value,
                            unavailableClipIds = missingMediaIssuesFlow.value.map { it.clipId }.toSet(),
                        )
                        notifyProjectMutation(EditUrgency.NORMAL, "proxy_generated")
                    }
                }
            }
        }
    }

    /** Ephemeral non-destructive toggle: does NOT trigger auto-save or alter saved project state. */
    fun toggleSplitWipe() {
        val current = splitWipeFlow.value
        splitWipeFlow.value = current.copy(enabled = !current.enabled)
    }

    /** Ephemeral wipe divider scrub: does NOT trigger auto-save. */
    fun updateSplitWipePosition(fraction: Float) {
        splitWipeFlow.value = splitWipeFlow.value.copy(
            positionFraction = fraction.coerceIn(0.05f, 0.95f),
        )
    }

    // -------------------------------------------------------------------------
    // 3. Smart Frame Freeze & Reference Snapshots
    // -------------------------------------------------------------------------

    fun captureFreezeFrameOnTimeline(freezeDurationMs: Long = 2_000L) {
        val service = freezeCaptureService ?: return
        val playback = previewEngine.playbackState.value
        if (playback.isPlaying) {
            previewEngine.setPlayWhenReady(false)
        }
        val posMs = playback.positionMs
        val currentLayers = allLayersLatest.value
        val target = currentLayers.firstOrNull { !it.isOverlay && posMs >= it.startMs && posMs < it.endMs }
            ?: currentLayers.lastOrNull { !it.isOverlay }
            ?: return
        val sourceTimeMs = (target.sourceOffsetMs + (posMs - target.startMs).coerceAtLeast(0L))

        viewModelScope.launch {
            val captured = service.captureExactFrameToFile(
                mediaUri = target.mediaUri,
                sourceTimeMs = sourceTimeMs,
                fallbackAspectRatio = target.mediaAspectRatio,
            ) ?: return@launch

            val snapshot = FrameSnapshot(
                id = "snap_${UUID.randomUUID().toString().take(8)}",
                projectId = projectId,
                timestampMs = posMs,
                imageUri = captured.fileUri,
                label = "FREEZE ${snapshotsLatest.value.size + 1}",
                aspectRatio = captured.aspectRatio,
            )
            val updatedSnapshots = (snapshotsLatest.value + snapshot).sortedBy { it.timestampMs }
            snapshotsLatest.value = updatedSnapshots
            repository.updateProjectSnapshotsTransient(projectId, updatedSnapshots)

            val updatedLayers = TimelineEditEngine.insertFreezeFrameAtPlayhead(
                clips = allLayersLatest.value,
                playheadMs = posMs,
                snapshotUri = captured.fileUri,
                mediaAspectRatio = captured.aspectRatio,
                freezeDurationMs = freezeDurationMs,
                rippleEnabled = rippleModeEnabledFlow.value,
            )
            val insertedFreezeId = updatedLayers.firstOrNull {
                it.isFreezeFrame && it.snapshotUri == captured.fileUri
            }?.clipId
            if (insertedFreezeId != null) {
                selectedClipIdFlow.value = insertedFreezeId
            }
            commitTimelineLayerMutation(updatedLayers, "freeze_frame_insert")
        }
    }

    fun captureReferenceSnapshot() {
        val service = freezeCaptureService ?: return
        val posMs = currentPositionMsSync()
        val currentLayers = allLayersLatest.value
        val target = currentLayers.firstOrNull { !it.isOverlay && posMs >= it.startMs && posMs < it.endMs }
            ?: currentLayers.lastOrNull { !it.isOverlay }
            ?: return
        val sourceTimeMs = (target.sourceOffsetMs + (posMs - target.startMs).coerceAtLeast(0L))

        viewModelScope.launch {
            val captured = service.captureExactFrameToFile(
                mediaUri = target.mediaUri,
                sourceTimeMs = sourceTimeMs,
                fallbackAspectRatio = target.mediaAspectRatio,
            ) ?: return@launch

            val snapshot = FrameSnapshot(
                id = "snap_${UUID.randomUUID().toString().take(8)}",
                projectId = projectId,
                timestampMs = posMs,
                imageUri = captured.fileUri,
                label = "REF ${snapshotsLatest.value.size + 1}",
                aspectRatio = captured.aspectRatio,
            )
            val updated = (snapshotsLatest.value + snapshot).sortedBy { it.timestampMs }
            snapshotsLatest.value = updated
            repository.updateProjectSnapshotsTransient(projectId, updated)
            notifyProjectMutation(EditUrgency.MAJOR, "snapshot_capture")
        }
    }

    fun deleteSnapshot(snapshotId: String) {
        val updated = snapshotsLatest.value.filterNot { it.id == snapshotId }
        snapshotsLatest.value = updated
        repository.updateProjectSnapshotsTransient(projectId, updated)
        notifyProjectMutation(EditUrgency.MAJOR, "snapshot_delete")
    }

    // -------------------------------------------------------------------------
    // 4. Full-Cycle Transition System & Text Fonts / Styles Overlays
    // -------------------------------------------------------------------------

    fun toggleTransitionEditor() {
        val next = !transitionEditorVisibleFlow.value
        transitionEditorVisibleFlow.value = next
        if (next) {
            liveOptionsVisibleFlow.value = false
            textEditorVisibleFlow.value = false
            exportOverlayVisibleFlow.value = false
        }
    }

    fun closeTransitionEditor() {
        transitionEditorVisibleFlow.value = false
    }

    fun updateSelectedTransition(
        spec: ClipTransitionSpec,
        urgency: EditUrgency = EditUrgency.NORMAL,
    ) {
        val selected = resolveSelectedLayerSync() ?: return
        val updatedLayers = allLayersLatest.value.map { layer ->
            if (layer.clipId == selected.clipId) layer.copy(transition = spec) else layer
        }
        allLayersLatest.value = updatedLayers
        repository.updateProjectLayersTransient(projectId, updatedLayers)
        notifyOrDeferMutation(
            fingerprint = computeCurrentFingerprint(layers = updatedLayers),
            urgency = urgency,
            reason = "transition_update",
        )
    }

    fun toggleTextEditor() {
        val next = !textEditorVisibleFlow.value
        textEditorVisibleFlow.value = next
        if (next) {
            liveOptionsVisibleFlow.value = false
            transitionEditorVisibleFlow.value = false
            exportOverlayVisibleFlow.value = false
            // Auto-create a text overlay if selected layer isn't already text and none visible at playhead
            val posMs = currentPositionMsSync()
            val selected = resolveSelectedLayerSync(allLayersLatest.value, posMs)
            if (selected?.textOverlay == null) {
                val existingVisibleText = computeVisibleLayersAt(allLayersLatest.value, posMs)
                    .lastOrNull { it.isTextLayer }
                if (existingVisibleText != null) {
                    selectedClipIdFlow.value = existingVisibleText.clipId
                } else {
                    addTextOverlayLayer()
                }
            }
        }
    }

    fun closeTextEditor() {
        textEditorVisibleFlow.value = false
    }

    fun addTextOverlayLayer(initialStyle: TextOverlayStyle = TextOverlayStyle()) {
        val posMs = currentPositionMsSync()
        val bmp = TextBitmapRasterizer.getOrRenderBitmap(initialStyle)
        val bmpAspect = if (bmp.height > 0) bmp.width.toFloat() / bmp.height.toFloat() else 2.6f
        val newTextLayer = TimelineEditEngine.createTextOverlayLayer(
            clips = allLayersLatest.value,
            playheadMs = posMs,
            style = initialStyle,
            projectAspectRatio = aspectRatioFlow.value,
            bitmapAspectRatio = bmpAspect,
        )
        val updated = (allLayersLatest.value + newTextLayer)
            .sortedWith(compareBy({ it.zIndex }, { it.startMs }))
        allLayersLatest.value = updated
        selectedClipIdFlow.value = newTextLayer.clipId
        repository.updateProjectLayersTransient(projectId, updated)
        notifyProjectMutation(EditUrgency.MAJOR, "text_layer_add")
    }

    fun updateSelectedTextStyle(
        style: TextOverlayStyle,
        urgency: EditUrgency = EditUrgency.CONTINUOUS,
    ) {
        val selected = resolveSelectedLayerSync() ?: return
        if (!selected.isTextLayer) return
        val bmp = TextBitmapRasterizer.getOrRenderBitmap(style)
        val bmpAspect = if (bmp.height > 0) (bmp.width.toFloat() / bmp.height.toFloat()).coerceIn(0.4f, 8.0f) else selected.mediaAspectRatio
        val updated = allLayersLatest.value.map { layer ->
            if (layer.clipId == selected.clipId) {
                layer.copy(textOverlay = style, mediaAspectRatio = bmpAspect)
            } else {
                layer
            }
        }
        allLayersLatest.value = updated
        repository.updateProjectLayersTransient(projectId, updated)
        notifyOrDeferMutation(
            fingerprint = computeCurrentFingerprint(layers = updated),
            urgency = urgency,
            reason = "text_style_update",
        )
    }

    // -------------------------------------------------------------------------
    // 5. Transparent Live-Preview Options Grid Upgrades
    // -------------------------------------------------------------------------

    fun toggleLiveOptionsOverlay() {
        val next = !liveOptionsVisibleFlow.value
        liveOptionsVisibleFlow.value = next
        if (next) {
            transitionEditorVisibleFlow.value = false
            textEditorVisibleFlow.value = false
            exportOverlayVisibleFlow.value = false
        }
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
    // 6. Offline Timeline & Recovery Upgrades
    // -------------------------------------------------------------------------

    fun dismissRecoveryNotice() {
        crashRecoveryBannerFlow.value = false
    }

    fun dropBeatMarkerAtPlayhead() {
        val posMs = currentPositionMsSync()
        val currentMarkers = markersLatest.value
        val marker = TimelineEditEngine.createMarkerAtPlayhead(
            projectId = projectId,
            timestampMs = posMs,
            existingCount = currentMarkers.size,
        )
        val updatedMarkers = (currentMarkers + marker).sortedBy { it.timestampMs }
        markersLatest.value = updatedMarkers
        repository.updateProjectMarkersTransient(projectId, updatedMarkers)
        notifyProjectMutation(EditUrgency.MAJOR, "marker_drop")
    }

    fun deleteMarker(markerId: String) {
        val updatedMarkers = markersLatest.value.filterNot { it.id == markerId }
        markersLatest.value = updatedMarkers
        repository.updateProjectMarkersTransient(projectId, updatedMarkers)
        notifyProjectMutation(EditUrgency.MAJOR, "marker_delete")
    }

    fun jumpToNextMarker() {
        val nextMs = TimelineEditEngine.findNextMarkerMs(currentPositionMsSync(), markersLatest.value) ?: return
        seekTo(nextMs, isInteractiveScrub = false)
    }

    fun jumpToPreviousMarker() {
        val prevMs = TimelineEditEngine.findPreviousMarkerMs(currentPositionMsSync(), markersLatest.value) ?: return
        seekTo(prevMs, isInteractiveScrub = false)
    }

    fun toggleRippleMode() {
        rippleModeEnabledFlow.value = !rippleModeEnabledFlow.value
        notifyProjectMutation(EditUrgency.MAJOR, "ripple_toggle")
    }

    fun splitSelectedAtPlayhead() {
        val allLayers = allLayersLatest.value
        val posMs = currentPositionMsSync()
        val targetId = resolveSelectedLayerSync(allLayers, posMs)?.clipId ?: return
        val updated = TimelineEditEngine.splitClipAtPlayhead(
            clips = allLayers,
            clipId = targetId,
            playheadMs = posMs,
        )
        if (updated !== allLayers) {
            commitTimelineLayerMutation(updated, "split_clip")
        }
    }

    fun deleteSelectedClip() {
        val allLayers = allLayersLatest.value
        val target = resolveSelectedLayerSync(allLayers) ?: return
        val updated = TimelineEditEngine.deleteClip(
            clips = allLayers,
            clipId = target.clipId,
            rippleEnabled = rippleModeEnabledFlow.value,
        )
        if (updated !== allLayers) {
            val nextSelection = updated.firstOrNull { it.trackId == target.trackId && it.startMs >= target.startMs }
                ?: updated.lastOrNull { it.trackId == target.trackId }
                ?: updated.firstOrNull()
            selectedClipIdFlow.value = nextSelection?.clipId
            commitTimelineLayerMutation(updated, "delete_clip")
        }
    }

    fun trimSelectedStart(deltaMs: Long) {
        val allLayers = allLayersLatest.value
        val targetId = resolveSelectedLayerSync(allLayers)?.clipId ?: return
        val updated = TimelineEditEngine.trimClipStart(
            clips = allLayers,
            clipId = targetId,
            deltaMs = deltaMs,
            rippleEnabled = rippleModeEnabledFlow.value,
        )
        if (updated !== allLayers) {
            commitTimelineLayerMutation(updated, "trim_start")
        }
    }

    fun trimSelectedEnd(deltaMs: Long) {
        val allLayers = allLayersLatest.value
        val targetId = resolveSelectedLayerSync(allLayers)?.clipId ?: return
        val updated = TimelineEditEngine.trimClipEnd(
            clips = allLayers,
            clipId = targetId,
            deltaMs = deltaMs,
            rippleEnabled = rippleModeEnabledFlow.value,
        )
        if (updated !== allLayers) {
            commitTimelineLayerMutation(updated, "trim_end")
        }
    }

    fun moveSelectedClip(direction: Int) {
        val allLayers = allLayersLatest.value
        val targetId = resolveSelectedLayerSync(allLayers)?.clipId ?: return
        val updated = TimelineEditEngine.moveClipIndexOnTrack(
            clips = allLayers,
            clipId = targetId,
            direction = direction,
            rippleEnabled = rippleModeEnabledFlow.value,
        )
        if (updated !== allLayers) {
            commitTimelineLayerMutation(updated, "reorder_clip")
        }
    }

    private fun commitTimelineLayerMutation(updated: List<PreviewLayerSpec>, reason: String) {
        allLayersLatest.value = updated
        repository.updateProjectLayersTransient(projectId, updated)
        val unavailableIds = missingMediaIssuesFlow.value.map { it.clipId }.toSet()
        previewEngine.syncTimelineClips(
            layers = updated,
            proxyMode = proxyModeFlow.value,
            unavailableClipIds = unavailableIds,
        )

        val totalDur = TimelineEditEngine.totalTimelineDurationMs(updated)
        val loop = loopRegionFlow.value
        if (loop.isValid && totalDur > LoopRegion.MIN_LOOP_SPAN_MS && loop.outMs > totalDur) {
            val clampedIn = loop.inMs.coerceIn(0L, totalDur - LoopRegion.MIN_LOOP_SPAN_MS)
            val clamped = loop.copy(inMs = clampedIn, outMs = totalDur)
            loopRegionFlow.value = clamped
            previewEngine.updateLoopRegion(clamped)
        }

        notifyProjectMutation(EditUrgency.MAJOR, reason)
        revalidateMediaSources()
    }

    // -------------------------------------------------------------------------
    // Missing / Moved Media Safety & Recovery Helpers
    // -------------------------------------------------------------------------

    private suspend fun validateLayersInternal(
        layers: List<PreviewLayerSpec> = allLayersLatest.value,
    ): List<MissingMediaIssue> {
        val ctx = appContext ?: return emptyList()
        val issues = MediaUriValidator.findMissingMediaIssues(ctx, layers)
        missingMediaIssuesFlow.value = issues
        return issues
    }

    fun revalidateMediaSources() {
        viewModelScope.launch {
            val layers = allLayersLatest.value
            val issues = validateLayersInternal(layers)
            previewEngine.syncTimelineClips(
                layers = layers,
                proxyMode = proxyModeFlow.value,
                unavailableClipIds = issues.map { it.clipId }.toSet(),
            )
        }
    }

    fun relinkClipMedia(clipId: String, newUri: String) {
        viewModelScope.launch {
            val ctx = appContext
            val probe = if (ctx != null) {
                MediaUriValidator.probeMedia(ctx, newUri)
            } else {
                com.rorn.editor.domain.model.MediaProbeResult(accessible = true, aspectRatio = null)
            }
            if (!probe.accessible) {
                val localized = if (ctx != null) {
                    RornLocaleController.createLocalizedContext(
                        ctx,
                        RornCommercialPreferencesStore(ctx).selectedLanguage.value,
                    )
                } else {
                    null
                }
                renderWarningFlow.value = localized?.getString(R.string.editor_relink_unreadable)
                    ?: "Selected file could not be opened. Pick a readable local video or image."
                return@launch
            }

            val updated = allLayersLatest.value.map { layer ->
                if (layer.clipId != clipId) {
                    layer
                } else if (layer.isFreezeFrame) {
                    layer.copy(
                        snapshotUri = newUri,
                        proxyUri = null,
                        mediaAspectRatio = probe.aspectRatio ?: layer.mediaAspectRatio,
                    )
                } else {
                    layer.copy(
                        mediaUri = newUri,
                        proxyUri = null,
                        mediaAspectRatio = probe.aspectRatio ?: layer.mediaAspectRatio,
                    )
                }
            }
            previewEngine.clearPlaybackError()
            renderWarningFlow.value = null
            allLayersLatest.value = updated
            repository.updateProjectLayersTransient(projectId, updated)
            val issues = validateLayersInternal(updated)
            previewEngine.syncTimelineClips(
                layers = updated,
                proxyMode = proxyModeFlow.value,
                unavailableClipIds = issues.map { it.clipId }.toSet(),
            )
            notifyProjectMutation(EditUrgency.MAJOR, "relink_media")
        }
    }

    fun removeMissingClip(clipId: String) {
        val current = allLayersLatest.value
        val updated = TimelineEditEngine.deleteClip(
            clips = current,
            clipId = clipId,
            rippleEnabled = rippleModeEnabledFlow.value,
        )
        missingMediaIssuesFlow.value = missingMediaIssuesFlow.value.filterNot { it.clipId == clipId }
        previewEngine.clearPlaybackError()
        if (updated !== current) {
            if (selectedClipIdFlow.value == clipId) {
                selectedClipIdFlow.value = updated.firstOrNull()?.clipId
            }
            commitTimelineLayerMutation(updated, "remove_missing_clip")
        }
    }

    fun reportRenderError(message: String) {
        if (renderWarningFlow.value != message) {
            renderWarningFlow.value = message
        }
    }

    fun dismissPlaybackOrRenderWarning() {
        renderWarningFlow.value = null
        previewEngine.clearPlaybackError()
    }

    fun setLoopInAtPlayhead() {
        val pos = currentPositionMsSync()
        val totalDur = maxOf(
            previewEngine.playbackState.value.durationMs,
            TimelineEditEngine.totalTimelineDurationMs(allLayersLatest.value),
        )
        val current = loopRegionFlow.value
        val nextOut = if (current.outMs <= pos + LoopRegion.MIN_LOOP_SPAN_MS) {
            maxOf(pos + 2_000L, totalDur).coerceAtLeast(pos + LoopRegion.MIN_LOOP_SPAN_MS + 1L)
        } else {
            current.outMs
        }
        val next = current.copy(inMs = pos, outMs = nextOut, enabled = true)
        updateLoopRegionInternal(next)
    }

    fun setLoopOutAtPlayhead() {
        val pos = currentPositionMsSync()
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
        val totalDur = maxOf(
            previewEngine.playbackState.value.durationMs,
            TimelineEditEngine.totalTimelineDurationMs(allLayersLatest.value),
        ).coerceAtLeast(1_000L)
        val next = if (!current.isValid) {
            val start = currentPositionMsSync().coerceIn(0L, (totalDur - 1_000L).coerceAtLeast(0L))
            val end = (start + 3_000L).coerceAtMost(totalDur)
            LoopRegion(inMs = start, outMs = maxOf(end, start + LoopRegion.MIN_LOOP_SPAN_MS + 1L), enabled = true)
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
    // 7. Export Preset Profiles (Media3 Transformer — Always Full Original Source)
    // -------------------------------------------------------------------------

    fun toggleExportOverlay() {
        val next = !exportOverlayVisibleFlow.value
        exportOverlayVisibleFlow.value = next
        if (next) {
            liveOptionsVisibleFlow.value = false
            transitionEditorVisibleFlow.value = false
            textEditorVisibleFlow.value = false
        }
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
        val stamp = System.currentTimeMillis()
        val outFile = File(outputDir, "rorn_${projectId}_${profile.id.name.lowercase()}_$stamp.mp4")
        exporter.startExport(
            projectId = projectId,
            layers = allLayersLatest.value,
            projectAspectRatio = aspectRatioFlow.value,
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
        previewEngine.setPlayWhenReady(!previewEngine.playbackState.value.isPlaying)
    }

    fun seekTo(positionMs: Long, isInteractiveScrub: Boolean) {
        isScrubbingTimelineFlow.value = isInteractiveScrub
        val targetMs = if (!isInteractiveScrub && snapEnabledFlow.value) {
            TimelineEditEngine.snapTimeToNearestMarker(positionMs, markersLatest.value)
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

    @Volatile
    private var resourcesReleased = false

    fun releaseResources() {
        if (resourcesReleased) return
        resourcesReleased = true
        autoSaveUseCase.release()
        proxyManager?.release()
        exporter.release()
        previewEngine.release()
    }

    override fun onCleared() {
        releaseResources()
        super.onCleared()
    }

    private data class GestureUiFlags(
        val selectedClipId: String?,
        val snapGuides: SnapGuideState,
        val snapEnabled: Boolean,
        val transformingPreview: Boolean,
        val scrubbingTimeline: Boolean,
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

    private data class StudioExtrasState(
        val proxyMode: ProxyMode,
        val isGeneratingProxy: Boolean,
        val splitWipe: SplitWipeState,
        val transitionEditorVisible: Boolean,
        val textEditorVisible: Boolean,
    )

    private data class HealthBundle(
        val missingMediaIssues: List<MissingMediaIssue>,
        val renderWarning: String?,
    )

    private data class ExportAndHealthBundle(
        val exportVisible: Boolean,
        val selectedProfile: ExportPresetProfile,
        val exportJobState: ExportJobState,
        val missingMediaIssues: List<MissingMediaIssue>,
        val renderWarning: String?,
    )

    private data class MetaBundle(
        val markers: List<TimelineMarker>,
        val snapshots: List<FrameSnapshot>,
        val saveUiState: AutoSaveUiState,
        val offlineTools: OfflineToolFlags,
        val studioExtras: StudioExtrasState,
        val exportHealth: ExportAndHealthBundle,
    )
}
