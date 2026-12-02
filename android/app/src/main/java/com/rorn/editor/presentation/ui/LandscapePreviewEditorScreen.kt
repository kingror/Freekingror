package com.rorn.editor.presentation.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.rorn.editor.domain.model.AutoSaveStatus
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.presentation.permissions.AutoSequentialPermissionLauncher
import com.rorn.editor.presentation.permissions.SequentialPermissionCoordinator
import com.rorn.editor.presentation.theme.RornNeonPalette
import com.rorn.editor.presentation.viewmodel.PreviewEditorUiState
import com.rorn.editor.presentation.viewmodel.PreviewEditorViewModel
import java.io.File
import java.util.Locale

/**
 * Fixed horizontal/landscape editing layout maximizing the #000000 preview canvas while
 * floating the transparent preset overlay, export preset overlay, subtle #00F3FF/#00FFFF
 * change-driven save indicator, In-Out loop scrub bar, beat markers, and Smart Trim / Ripple dock.
 */
@Composable
fun LandscapePreviewEditorScreen(
    viewModel: PreviewEditorViewModel,
    timelineContent: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    permissionCoordinator: SequentialPermissionCoordinator = remember { SequentialPermissionCoordinator() },
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val uiState by viewModel.uiState.collectAsState()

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

    // Automatic one-by-one native Android system permission dialogs on startup (zero separate screen)
    AutoSequentialPermissionLauncher(coordinator = permissionCoordinator)

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(RornNeonPalette.PureBlack),
    ) {
        // Upper Studio Band: Maximized Preview Canvas + Transparent Overlays + Slim Neon Rail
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
                    modifier = Modifier.fillMaxSize(),
                )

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
                    val label = if (isSavingNow) "SAVING" else "SAVED"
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
                        text = "RECOVERED CHECKPOINT · TAP TO DISMISS",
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
                        presets = uiState.filteredPresets,
                        onSelectCategory = viewModel::selectPresetCategory,
                        onSelectPreset = viewModel::selectColorPreset,
                        onIntensityChanged = viewModel::updatePresetIntensity,
                        onHoldBypassChanged = viewModel::setHoldBypass,
                        onClose = viewModel::closeLiveOptionsOverlay,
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
                    snapEnabled = uiState.snapEnabled,
                    aspectLocked = uiState.isAspectRatioLocked,
                    nudgePadVisible = uiState.nudgePadVisible,
                    looksVisible = uiState.liveOptionsVisible,
                    exportVisible = uiState.exportOverlayVisible,
                    previewMaximized = uiState.previewMaximized,
                    onTogglePlay = viewModel::togglePlayPause,
                    onToggleLooks = viewModel::toggleLiveOptionsOverlay,
                    onToggleNudgePad = viewModel::toggleNudgePad,
                    onToggleAspectLock = viewModel::toggleAspectRatioLock,
                    onToggleSnap = viewModel::toggleSnap,
                    onToggleExport = viewModel::toggleExportOverlay,
                    onToggleMaximize = viewModel::togglePreviewMaximized,
                )
            }
        }

        // Compact Docked Transport Scrub Bar (#000000 surface, #00FFFF thumb, Loop Region + Markers)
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

        // Docked Multi-Track Timeline Strip (stays ultra-compact when maximized)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(if (uiState.previewMaximized) 88.dp else 118.dp)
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
                    onPrevMarker = viewModel::jumpToPreviousMarker,
                    onNextMarker = viewModel::jumpToNextMarker,
                    onDeleteMarker = viewModel::deleteMarker,
                    onSeekTo = { ms -> viewModel.seekTo(ms, isInteractiveScrub = false) },
                )
            }
        }
    }
}

@Composable
private fun DockedNeonPreviewRail(
    isPlaying: Boolean,
    snapEnabled: Boolean,
    aspectLocked: Boolean,
    nudgePadVisible: Boolean,
    looksVisible: Boolean,
    exportVisible: Boolean,
    previewMaximized: Boolean,
    onTogglePlay: () -> Unit,
    onToggleLooks: () -> Unit,
    onToggleNudgePad: () -> Unit,
    onToggleAspectLock: () -> Unit,
    onToggleSnap: () -> Unit,
    onToggleExport: () -> Unit,
    onToggleMaximize: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(70.dp)
            .fillMaxHeight()
            .background(RornNeonPalette.StudioVoid)
            .border(width = 1.dp, color = RornNeonPalette.DockBorder)
            .padding(vertical = 6.dp, horizontal = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        NeonRailChip(
            label = if (isPlaying) "PAUSE" else "PLAY",
            active = isPlaying,
            onClick = onTogglePlay,
        )
        NeonRailChip(
            label = "LOOKS",
            active = looksVisible,
            onClick = onToggleLooks,
        )
        NeonRailChip(
            label = "NUDGE",
            active = nudgePadVisible,
            onClick = onToggleNudgePad,
        )
        NeonRailChip(
            label = if (aspectLocked) "LOCK" else "FREE",
            active = aspectLocked,
            onClick = onToggleAspectLock,
        )
        NeonRailChip(
            label = "SNAP",
            active = snapEnabled,
            onClick = onToggleSnap,
        )
        NeonRailChip(
            label = "EXPORT",
            active = exportVisible,
            onClick = onToggleExport,
        )
        NeonRailChip(
            label = if (previewMaximized) "DOCK" else "MAX",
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
            text = formatTimecodeMs(positionMs),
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
                value = (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f),
                onValueChange = { frac -> onScrub((frac * durationMs).toLong()) },
                onValueChangeFinished = { onScrubFinished(positionMs) },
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

        NeonCompactChip(label = "MARK", active = false, onClick = onDropMarker)
        NeonCompactChip(label = "IN", active = loopRegion.enabled && loopRegion.isValid, onClick = onSetLoopIn)
        NeonCompactChip(label = "OUT", active = loopRegion.enabled && loopRegion.isValid, onClick = onSetLoopOut)
        NeonCompactChip(label = "LOOP", active = loopRegion.enabled, onClick = onToggleLoop)

        if (previewMaximized) {
            NeonCompactChip(
                label = if (isPlaying) "PAUSE" else "PLAY",
                active = isPlaying,
                onClick = onTogglePlay,
            )
            NeonCompactChip(label = "DOCK", active = true, onClick = onToggleMaximize)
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
        // Offline Timeline Action Strip: Split, Smart Trim/Ripple Delete, Marker Jump
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NeonCompactChip(
                    label = if (uiState.rippleModeEnabled) "RIPPLE: ON" else "RIPPLE: GAP",
                    active = uiState.rippleModeEnabled,
                    onClick = onToggleRipple,
                )
                NeonCompactChip(label = "SPLIT", active = false, onClick = onSplitAtPlayhead)
                NeonCompactChip(label = "TRIM IN+", active = false, onClick = { onTrimStart(250L) })
                NeonCompactChip(label = "TRIM OUT−", active = false, onClick = { onTrimEnd(-250L) })
                NeonCompactChip(label = "DELETE", active = false, onClick = onDeleteClip)
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NeonCompactChip(label = "◀ MK", active = false, onClick = onPrevMarker)
                NeonCompactChip(label = "MK ▶", active = false, onClick = onNextMarker)
            }
        }

        // Clip Blocks & Markers Strip
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(horizontal = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            items(uiState.allLayers, key = { it.clipId }) { clip ->
                val selected = clip.clipId == uiState.selectedClipId
                Column(
                    modifier = Modifier
                        .width(126.dp)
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
                        text = clip.clipId,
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
