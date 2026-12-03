package com.rorn.editor.presentation.ui

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.rorn.editor.R
import com.rorn.editor.domain.model.AutoSaveStatus
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.ProxyMode
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.presentation.i18n.RornLtrVideoStageProvider
import com.rorn.editor.presentation.permissions.AutoSequentialPermissionLauncher
import com.rorn.editor.presentation.permissions.SequentialPermissionCoordinator
import com.rorn.editor.presentation.theme.RornNeonPalette
import com.rorn.editor.presentation.viewmodel.PreviewEditorUiState
import com.rorn.editor.presentation.viewmodel.PreviewEditorViewModel
import java.io.File
import java.util.Locale

/**
 * Fixed horizontal/landscape editing layout maximizing the #000000 preview canvas while
 * floating transparent presets, full-cycle transition editor, text font/style editor,
 * interactive A/B split wipe, Proxy draft toggle, export preset overlay, subtle #00F3FF/#00FFFF
 * save indicator, loop scrub bar, beat markers, freeze frames, and Smart Trim / Ripple dock.
 */
@Composable
fun LandscapePreviewEditorScreen(
    viewModel: PreviewEditorViewModel,
    timelineContent: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    permissionCoordinator: SequentialPermissionCoordinator = remember { SequentialPermissionCoordinator() },
    runStartupPermissions: Boolean = true,
    onBackToHome: (() -> Unit)? = null,
    onOpenSettings: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val uiState by viewModel.uiState.collectAsState()
    var pendingRelinkClipId by remember { mutableStateOf<String?>(null) }

    val relinkPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        val targetClipId = pendingRelinkClipId
        pendingRelinkClipId = null
        if (uri != null && targetClipId != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            viewModel.relinkClipMedia(targetClipId, uri.toString())
        }
    }

    // Flush unsaved project edits cleanly on background (ON_STOP) or composable exit
    DisposableEffect(lifecycleOwner, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) {
                viewModel.onLifecycleBackgrounded()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            viewModel.onLifecycleBackgrounded()
        }
    }

    if (runStartupPermissions) {
        // Automatic one-by-one native Android system permission dialogs on startup (zero separate screen)
        AutoSequentialPermissionLauncher(coordinator = permissionCoordinator)
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(RornNeonPalette.PureBlack),
    ) {
        // Upper Studio Band: Maximized Preview Canvas + Floating Translucent Overlays + Slim Neon Rail
        Row(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(RornNeonPalette.PureBlack),
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            ) {
                InteractivePreviewCanvas(
                    uiState = uiState,
                    onAttachVideoSurface = { surface ->
                        viewModel.previewEngine.attachGlSurface(surface)
                    },
                    onTouchDown = viewModel::onTouchDownOnPreview,
                    onTransformGesture = viewModel::onTransformGesture,
                    onGestureEnd = viewModel::onGestureEnd,
                    onDoubleTapReset = viewModel::onDoubleTapReset,
                    onMicroNudge = viewModel::nudgeSelectedTransform,
                    onToggleAspectLock = viewModel::toggleAspectRatioLock,
                    onResetCenter = viewModel::resetSelectedTransform,
                    onSplitWipePositionChanged = viewModel::updateSplitWipePosition,
                    onRenderError = viewModel::reportRenderError,
                    modifier = Modifier.fillMaxSize(),
                )

                // Missing / Moved / Revoked Media Recovery Overlay (never crashes on dead files)
                val firstMissing = uiState.missingMediaIssues.firstOrNull()
                if (firstMissing != null) {
                    Column(
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .padding(top = 10.dp, start = 16.dp, end = 16.dp)
                            .fillMaxWidth(0.76f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(RornNeonPalette.PureBlack.copy(alpha = 0.92f))
                            .border(1.5.dp, RornNeonPalette.NeonCyan, RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = stringResource(
                                R.string.editor_missing_media_title,
                                uiState.missingMediaIssues.size,
                            ),
                            color = RornNeonPalette.NeonCyan,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                        )
                        Text(
                            text = stringResource(
                                R.string.editor_missing_media_body,
                                firstMissing.clipLabel,
                            ),
                            color = RornNeonPalette.HudTextPrimary,
                            fontSize = 10.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                        ) {
                            Text(
                                text = stringResource(R.string.editor_recheck),
                                color = RornNeonPalette.HudTextMuted,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                                    .clickable(onClick = viewModel::revalidateMediaSources)
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                            Text(
                                text = stringResource(R.string.editor_remove_clip),
                                color = RornNeonPalette.HudTextPrimary,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(RornNeonPalette.StudioVoid)
                                    .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                                    .clickable { viewModel.removeMissingClip(firstMissing.clipId) }
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                            Text(
                                text = stringResource(R.string.editor_relink_media),
                                color = RornNeonPalette.PureBlack,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(RornNeonPalette.NeonCyan)
                                    .clickable {
                                        pendingRelinkClipId = firstMissing.clipId
                                        relinkPickerLauncher.launch(arrayOf("video/*", "image/*"))
                                    }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }

                // Recoverable Playback / OpenGL Error Banner
                val activeWarning = uiState.renderWarning ?: uiState.playbackError
                if (activeWarning != null && firstMissing == null) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .padding(top = 10.dp, start = 16.dp, end = 16.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(RornNeonPalette.PureBlack.copy(alpha = 0.90f))
                            .border(1.dp, RornNeonPalette.NeonBlue, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = activeWarning,
                            color = RornNeonPalette.HudTextPrimary,
                            fontSize = 10.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Text(
                            text = stringResource(R.string.action_dismiss),
                            color = RornNeonPalette.NeonCyan,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, RornNeonPalette.NeonCyan, RoundedCornerShape(6.dp))
                                .clickable(onClick = viewModel::dismissPlaybackOrRenderWarning)
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }

                // Subtle #00F3FF / #00FFFF status pill shown ONLY during active saving or brief Saved confirmation
                val showSavePill = uiState.autoSaveStatus == AutoSaveStatus.SAVING ||
                    uiState.autoSaveStatus == AutoSaveStatus.SAVED
                AnimatedVisibility(
                    visible = showSavePill,
                    enter = fadeIn(tween(90)),
                    exit = fadeOut(tween(240)),
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(8.dp),
                ) {
                    val isSavingNow = uiState.autoSaveStatus == AutoSaveStatus.SAVING
                    val accent = if (isSavingNow) RornNeonPalette.NeonBlue else RornNeonPalette.NeonCyan
                    val label = stringResource(
                        if (isSavingNow) R.string.editor_saving else R.string.editor_saved,
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(RornNeonPalette.PureBlack.copy(alpha = 0.82f))
                            .border(1.dp, accent.copy(alpha = 0.72f), RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(accent),
                        )
                        Text(
                            text = label,
                            color = accent,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                }

                // Lightweight Crash Recovery indicator if prior session closed mid-edit
                AnimatedVisibility(
                    visible = uiState.hasPendingCrashRecovery,
                    enter = fadeIn(tween(120)),
                    exit = fadeOut(tween(180)),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp),
                ) {
                    Text(
                        text = stringResource(R.string.editor_recovered_checkpoint),
                        color = RornNeonPalette.NeonCyan,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(RornNeonPalette.PureBlack.copy(alpha = 0.84f))
                            .border(1.dp, RornNeonPalette.NeonCyan.copy(alpha = 0.6f), RoundedCornerShape(6.dp))
                            .clickable(onClick = viewModel::dismissRecoveryNotice)
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }

                if (uiState.liveOptionsVisible) {
                    TransparentLiveOptionsOverlay(
                        selectedPresetId = uiState.selectedPresetId,
                        selectedCategory = uiState.selectedCategory,
                        presetIntensity = uiState.presetIntensity,
                        isBypassing = uiState.isBypassingGrade,
                        splitWipeEnabled = uiState.splitWipe.enabled,
                        presets = uiState.filteredPresets,
                        onSelectCategory = viewModel::selectPresetCategory,
                        onSelectPreset = viewModel::selectColorPreset,
                        onIntensityChanged = viewModel::updatePresetIntensity,
                        onHoldBypassChanged = viewModel::setHoldBypass,
                        onToggleSplitWipe = viewModel::toggleSplitWipe,
                        onClose = viewModel::closeLiveOptionsOverlay,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }

                if (uiState.transitionEditorVisible) {
                    TransitionEditorOverlay(
                        clipLabel = uiState.selectedLayer?.clipId ?: "CLIP",
                        transition = uiState.selectedTransition,
                        onUpdateTransition = viewModel::updateSelectedTransition,
                        onClose = viewModel::closeTransitionEditor,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }

                if (uiState.textEditorVisible) {
                    TextStyleEditorOverlay(
                        textStyle = uiState.selectedTextStyle,
                        onAddTextLayer = { viewModel.addTextOverlayLayer() },
                        onUpdateTextStyle = viewModel::updateSelectedTextStyle,
                        onClose = viewModel::closeTextEditor,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }

                if (uiState.exportOverlayVisible) {
                    ExportPresetOverlay(
                        selectedProfile = uiState.selectedExportProfile,
                        exportJobState = uiState.exportJobState,
                        onSelectProfile = viewModel::selectExportProfile,
                        onStartExport = {
                            val exportDir = File(context.getExternalFilesDir(null) ?: context.filesDir, "exports")
                            viewModel.startOfflineExport(exportDir)
                        },
                        onCancelExport = viewModel::cancelOfflineExport,
                        onDismissResult = viewModel::dismissExportResult,
                        onClose = viewModel::closeExportOverlay,
                        modifier = Modifier.align(Alignment.Center),
                    )
                }
            }

            if (!uiState.previewMaximized) {
                DockedNeonPreviewRail(
                    isPlaying = uiState.isPlaying,
                    proxyMode = uiState.proxyMode,
                    splitWipeEnabled = uiState.splitWipe.enabled,
                    snapEnabled = uiState.snapEnabled,
                    aspectLocked = uiState.isAspectRatioLocked,
                    nudgePadVisible = uiState.nudgePadVisible,
                    looksVisible = uiState.liveOptionsVisible,
                    transitionVisible = uiState.transitionEditorVisible,
                    textVisible = uiState.textEditorVisible,
                    exportVisible = uiState.exportOverlayVisible,
                    previewMaximized = uiState.previewMaximized,
                    onBackToHome = onBackToHome,
                    onOpenSettings = onOpenSettings,
                    onTogglePlay = viewModel::togglePlayPause,
                    onToggleProxyMode = viewModel::toggleProxyMode,
                    onToggleSplitWipe = viewModel::toggleSplitWipe,
                    onToggleLooks = viewModel::toggleLiveOptionsOverlay,
                    onToggleTransition = viewModel::toggleTransitionEditor,
                    onToggleText = viewModel::toggleTextEditor,
                    onToggleNudgePad = viewModel::toggleNudgePad,
                    onToggleAspectLock = viewModel::toggleAspectRatioLock,
                    onToggleSnap = viewModel::toggleSnap,
                    onToggleExport = viewModel::toggleExportOverlay,
                    onToggleMaximize = viewModel::togglePreviewMaximized,
                )
            }
        }

        // Compact Docked Transport Scrub Bar (#000000 surface, #00FFFF thumb, Loop Region + Markers)
        // Kept strictly LTR so playback progress, timecode, and scrub gestures always move left-to-right.
        RornLtrVideoStageProvider {
            CompactTransportBar(
                positionMs = uiState.positionMs,
                durationMs = uiState.durationMs.coerceAtLeast(1L),
                isPlaying = uiState.isPlaying,
                previewMaximized = uiState.previewMaximized,
                loopRegion = uiState.loopRegion,
                markers = uiState.markers,
                onTogglePlay = viewModel::togglePlayPause,
                onScrub = { posMs -> viewModel.seekTo(posMs, isInteractiveScrub = true) },
                onScrubFinished = { posMs -> viewModel.seekTo(posMs, isInteractiveScrub = false) },
                onDropMarker = viewModel::dropBeatMarkerAtPlayhead,
                onSetLoopIn = viewModel::setLoopInAtPlayhead,
                onSetLoopOut = viewModel::setLoopOutAtPlayhead,
                onToggleLoop = viewModel::toggleLoopEnabled,
                onToggleMaximize = viewModel::togglePreviewMaximized,
            )
        }

        // Docked Multi-Track Timeline Strip (stays ultra-compact when maximized, strictly chronological LTR)
        RornLtrVideoStageProvider {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(if (uiState.previewMaximized) 88.dp else 120.dp)
                    .background(RornNeonPalette.StudioVoid)
                    .border(width = 1.dp, color = RornNeonPalette.DockBorder),
            ) {
                if (timelineContent != null) {
                    timelineContent()
                } else {
                    DefaultOfflineTimelineDock(
                        uiState = uiState,
                        onSelectClip = viewModel::selectClip,
                        onSplitAtPlayhead = viewModel::splitSelectedAtPlayhead,
                        onDeleteClip = viewModel::deleteSelectedClip,
                        onToggleRipple = viewModel::toggleRippleMode,
                        onTrimStart = viewModel::trimSelectedStart,
                        onTrimEnd = viewModel::trimSelectedEnd,
                        onMoveClip = viewModel::moveSelectedClip,
                        onCaptureFreezeFrame = { viewModel.captureFreezeFrameOnTimeline() },
                        onCaptureSnapshot = viewModel::captureReferenceSnapshot,
                        onDeleteSnapshot = viewModel::deleteSnapshot,
                        onPrevMarker = viewModel::jumpToPreviousMarker,
                        onNextMarker = viewModel::jumpToNextMarker,
                        onDeleteMarker = viewModel::deleteMarker,
                        onSeekTo = { ms -> viewModel.seekTo(ms, isInteractiveScrub = false) },
                    )
                }
            }
        }
    }
}

@Composable
private fun DockedNeonPreviewRail(
    isPlaying: Boolean,
    proxyMode: ProxyMode,
    splitWipeEnabled: Boolean,
    snapEnabled: Boolean,
    aspectLocked: Boolean,
    nudgePadVisible: Boolean,
    looksVisible: Boolean,
    transitionVisible: Boolean,
    textVisible: Boolean,
    exportVisible: Boolean,
    previewMaximized: Boolean,
    onBackToHome: (() -> Unit)?,
    onOpenSettings: (() -> Unit)?,
    onTogglePlay: () -> Unit,
    onToggleProxyMode: () -> Unit,
    onToggleSplitWipe: () -> Unit,
    onToggleLooks: () -> Unit,
    onToggleTransition: () -> Unit,
    onToggleText: () -> Unit,
    onToggleNudgePad: () -> Unit,
    onToggleAspectLock: () -> Unit,
    onToggleSnap: () -> Unit,
    onToggleExport: () -> Unit,
    onToggleMaximize: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(72.dp)
            .fillMaxHeight()
            .background(RornNeonPalette.StudioVoid)
            .border(width = 1.dp, color = RornNeonPalette.DockBorder)
            .verticalScroll(rememberScrollState())
            .padding(vertical = 6.dp, horizontal = 6.dp),
        verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (onBackToHome != null) {
            NeonRailChip(
                label = stringResource(R.string.rail_home),
                active = false,
                onClick = onBackToHome,
            )
        }
        if (onOpenSettings != null) {
            NeonRailChip(
                label = stringResource(R.string.rail_theme),
                active = false,
                onClick = onOpenSettings,
            )
        }
        NeonRailChip(
            label = stringResource(if (isPlaying) R.string.rail_pause else R.string.rail_play),
            active = isPlaying,
            onClick = onTogglePlay,
        )
        NeonRailChip(
            label = stringResource(
                when (proxyMode) {
                    ProxyMode.AUTO_DRAFT -> R.string.rail_proxy_auto
                    ProxyMode.FORCE_PROXY -> R.string.rail_proxy_on
                    ProxyMode.OFF -> R.string.rail_proxy_off
                },
            ),
            active = proxyMode != ProxyMode.OFF,
            onClick = onToggleProxyMode,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_ab),
            active = splitWipeEnabled,
            onClick = onToggleSplitWipe,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_looks),
            active = looksVisible,
            onClick = onToggleLooks,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_trans),
            active = transitionVisible,
            onClick = onToggleTransition,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_text),
            active = textVisible,
            onClick = onToggleText,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_nudge),
            active = nudgePadVisible,
            onClick = onToggleNudgePad,
        )
        NeonRailChip(
            label = stringResource(if (aspectLocked) R.string.rail_lock else R.string.rail_free),
            active = aspectLocked,
            onClick = onToggleAspectLock,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_snap),
            active = snapEnabled,
            onClick = onToggleSnap,
        )
        NeonRailChip(
            label = stringResource(R.string.rail_export),
            active = exportVisible,
            onClick = onToggleExport,
        )
        NeonRailChip(
            label = stringResource(if (previewMaximized) R.string.rail_dock else R.string.rail_max),
            active = previewMaximized,
            onClick = onToggleMaximize,
        )
    }
}

@Composable
private fun CompactTransportBar(
    positionMs: Long,
    durationMs: Long,
    isPlaying: Boolean,
    previewMaximized: Boolean,
    loopRegion: LoopRegion,
    markers: List<TimelineMarker>,
    onTogglePlay: () -> Unit,
    onScrub: (Long) -> Unit,
    onScrubFinished: (Long) -> Unit,
    onDropMarker: () -> Unit,
    onSetLoopIn: () -> Unit,
    onSetLoopOut: () -> Unit,
    onToggleLoop: () -> Unit,
    onToggleMaximize: () -> Unit,
) {
    var isScrubbingLocally by remember { mutableStateOf(false) }
    var localScrubMs by remember { mutableLongStateOf(positionMs) }
    val displayPosMs = if (isScrubbingLocally) localScrubMs else positionMs

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(40.dp)
            .background(RornNeonPalette.PureBlack)
            .border(width = 1.dp, color = RornNeonPalette.DockBorder)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = formatTimecodeMs(displayPosMs),
            color = RornNeonPalette.NeonCyan,
            fontSize = 10.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Bold,
        )

        // Scrub bar with visual Loop Region band & Beat Marker pins
        Box(
            modifier = Modifier.weight(1f),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(20.dp)
                    .padding(horizontal = 8.dp),
            ) {
                val dur = durationMs.coerceAtLeast(1L).toFloat()
                if (loopRegion.isValid) {
                    val inFrac = (loopRegion.inMs / dur).coerceIn(0f, 1f)
                    val outFrac = (loopRegion.outMs / dur).coerceIn(inFrac, 1f)
                    val leftX = size.width * inFrac
                    val rightX = size.width * outFrac
                    val bandColor = if (loopRegion.enabled) {
                        RornNeonPalette.NeonBlue.copy(alpha = 0.25f)
                    } else {
                        RornNeonPalette.DockBorder.copy(alpha = 0.45f)
                    }
                    drawRect(
                        color = bandColor,
                        topLeft = Offset(leftX, 2f),
                        size = Size((rightX - leftX).coerceAtLeast(2f), size.height - 4f),
                    )
                    val bracketColor = if (loopRegion.enabled) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextMuted
                    drawLine(bracketColor, Offset(leftX, 0f), Offset(leftX, size.height), strokeWidth = 2.5f)
                    drawLine(bracketColor, Offset(rightX, 0f), Offset(rightX, size.height), strokeWidth = 2.5f)
                }

                for (mk in markers) {
                    val frac = (mk.timestampMs / dur).coerceIn(0f, 1f)
                    val mx = size.width * frac
                    drawCircle(
                        color = RornNeonPalette.NeonCyan,
                        radius = 3.5f,
                        center = Offset(mx, 3f),
                    )
                }
            }

            Slider(
                value = (displayPosMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f),
                onValueChange = { frac ->
                    val targetMs = (frac * durationMs).toLong().coerceIn(0L, durationMs)
                    isScrubbingLocally = true
                    localScrubMs = targetMs
                    onScrub(targetMs)
                },
                onValueChangeFinished = {
                    val releaseMs = if (isScrubbingLocally) localScrubMs else positionMs
                    isScrubbingLocally = false
                    onScrubFinished(releaseMs)
                },
                colors = SliderDefaults.colors(
                    thumbColor = RornNeonPalette.NeonCyan,
                    activeTrackColor = RornNeonPalette.NeonBlue,
                    inactiveTrackColor = RornNeonPalette.DockBorder,
                ),
                modifier = Modifier.fillMaxWidth(),
            )
        }

        Text(
            text = formatTimecodeMs(durationMs),
            color = RornNeonPalette.HudTextMuted,
            fontSize = 10.sp,
            fontFamily = FontFamily.Monospace,
        )

        NeonCompactChip(
            label = stringResource(R.string.transport_mark),
            active = false,
            onClick = onDropMarker,
        )
        NeonCompactChip(
            label = stringResource(R.string.transport_in),
            active = loopRegion.enabled && loopRegion.isValid,
            onClick = onSetLoopIn,
        )
        NeonCompactChip(
            label = stringResource(R.string.transport_out),
            active = loopRegion.enabled && loopRegion.isValid,
            onClick = onSetLoopOut,
        )
        NeonCompactChip(
            label = stringResource(R.string.transport_loop),
            active = loopRegion.enabled,
            onClick = onToggleLoop,
        )

        if (previewMaximized) {
            NeonCompactChip(
                label = stringResource(if (isPlaying) R.string.rail_pause else R.string.rail_play),
                active = isPlaying,
                onClick = onTogglePlay,
            )
            NeonCompactChip(
                label = stringResource(R.string.rail_dock),
                active = true,
                onClick = onToggleMaximize,
            )
        }
    }
}

@Composable
private fun DefaultOfflineTimelineDock(
    uiState: PreviewEditorUiState,
    onSelectClip: (String) -> Unit,
    onSplitAtPlayhead: () -> Unit,
    onDeleteClip: () -> Unit,
    onToggleRipple: () -> Unit,
    onTrimStart: (Long) -> Unit,
    onTrimEnd: (Long) -> Unit,
    onMoveClip: (Int) -> Unit,
    onCaptureFreezeFrame: () -> Unit,
    onCaptureSnapshot: () -> Unit,
    onDeleteSnapshot: (String) -> Unit,
    onPrevMarker: () -> Unit,
    onNextMarker: () -> Unit,
    onDeleteMarker: (String) -> Unit,
    onSeekTo: (Long) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Offline Timeline Action Strip: Split, Smart Trim/Ripple Delete, Freeze/Snapshot, Reorder, Marker Jump
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            NeonCompactChip(
                label = stringResource(
                    if (uiState.rippleModeEnabled) R.string.timeline_ripple_on else R.string.timeline_ripple_gap,
                ),
                active = uiState.rippleModeEnabled,
                onClick = onToggleRipple,
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_split),
                active = false,
                onClick = onSplitAtPlayhead,
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_freeze),
                active = false,
                onClick = onCaptureFreezeFrame,
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_snap_img),
                active = false,
                onClick = onCaptureSnapshot,
            )
            NeonCompactChip(label = "IN−", active = false, onClick = { onTrimStart(-250L) })
            NeonCompactChip(label = "IN+", active = false, onClick = { onTrimStart(250L) })
            NeonCompactChip(label = "OUT−", active = false, onClick = { onTrimEnd(-250L) })
            NeonCompactChip(label = "OUT+", active = false, onClick = { onTrimEnd(250L) })
            NeonCompactChip(
                label = stringResource(R.string.timeline_move_left),
                active = false,
                onClick = { onMoveClip(-1) },
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_move_right),
                active = false,
                onClick = { onMoveClip(1) },
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_delete),
                active = false,
                onClick = onDeleteClip,
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_prev_mk),
                active = false,
                onClick = onPrevMarker,
            )
            NeonCompactChip(
                label = stringResource(R.string.timeline_next_mk),
                active = false,
                onClick = onNextMarker,
            )
        }

        // Clip Blocks, Reference Snapshots & Markers Strip
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(horizontal = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            items(uiState.allLayers, key = { it.clipId }) { clip ->
                val selected = clip.clipId == uiState.selectedClipId
                val badge = when {
                    clip.isFreezeFrame -> "[FRZ] "
                    clip.isTextLayer -> "[TXT] "
                    clip.transition.isActive -> "[TR] "
                    else -> ""
                }
                Column(
                    modifier = Modifier
                        .width(134.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(
                            if (selected) RornNeonPalette.NeonBlue.copy(alpha = 0.16f)
                            else RornNeonPalette.PureBlack,
                        )
                        .border(
                            width = if (selected) 1.5.dp else 1.dp,
                            color = if (selected) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                            shape = RoundedCornerShape(8.dp),
                        )
                        .clickable {
                            onSelectClip(clip.clipId)
                            onSeekTo(clip.startMs)
                        }
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                ) {
                    Text(
                        text = "$badge${clip.textOverlay?.text ?: clip.clipId}",
                        color = if (selected) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${formatTimecodeMs(clip.startMs)} · ${clip.durationMs}ms",
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }

            items(uiState.snapshots, key = { it.id }) { snapshot ->
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(RornNeonPalette.PureBlack)
                        .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.7f), RoundedCornerShape(8.dp))
                        .clickable { onSeekTo(snapshot.timestampMs) }
                        .padding(horizontal = 7.dp, vertical = 5.dp),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "${snapshot.label} ${formatTimecodeMs(snapshot.timestampMs)}",
                        color = RornNeonPalette.NeonBlue,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = "×",
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 10.sp,
                        modifier = Modifier.clickable { onDeleteSnapshot(snapshot.id) },
                    )
                }
            }

            items(uiState.markers, key = { it.id }) { marker ->
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(RornNeonPalette.PureBlack)
                        .border(1.dp, RornNeonPalette.NeonCyan.copy(alpha = 0.6f), RoundedCornerShape(8.dp))
                        .clickable { onSeekTo(marker.timestampMs) }
                        .padding(horizontal = 7.dp, vertical = 5.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "${marker.label} ${formatTimecodeMs(marker.timestampMs)}",
                        color = RornNeonPalette.NeonCyan,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = "×",
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 10.sp,
                        modifier = Modifier.clickable { onDeleteMarker(marker.id) },
                    )
                }
            }
        }
    }
}

@Composable
private fun NeonRailChip(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val borderColor = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder
    val bgColor = if (active) RornNeonPalette.NeonCyan.copy(alpha = 0.16f) else RornNeonPalette.PureBlack
    val textColor = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(bgColor)
            .border(1.dp, borderColor, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = textColor,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace,
        )
    }
}

@Composable
private fun NeonCompactChip(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Text(
        text = label,
        color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary,
        fontSize = 9.sp,
        fontWeight = FontWeight.Bold,
        fontFamily = FontFamily.Monospace,
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(
                if (active) RornNeonPalette.NeonCyan.copy(alpha = 0.16f)
                else RornNeonPalette.PureBlack,
            )
            .border(
                width = 1.dp,
                color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                shape = RoundedCornerShape(6.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 7.dp, vertical = 4.dp),
    )
}

private fun formatTimecodeMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    val frames = ((ms % 1000L) * 30L / 1000L).coerceIn(0L, 29L)
    return String.format(Locale.US, "%02d:%02d:%02d", mins, secs, frames)
}
