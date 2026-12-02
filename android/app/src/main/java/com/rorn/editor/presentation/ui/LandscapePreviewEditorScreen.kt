package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.presentation.permissions.AutoSequentialPermissionLauncher
import com.rorn.editor.presentation.permissions.SequentialPermissionCoordinator
import com.rorn.editor.presentation.theme.RornNeonPalette
import com.rorn.editor.presentation.viewmodel.PreviewEditorViewModel
import java.util.Locale

/**
 * Fixed horizontal/landscape editing layout maximizing the #000000 preview canvas while
 * floating the transparent preset overlay directly over live playback and launching runtime
 * permissions sequentially one-by-one without a separate permission screen.
 */
@Composable
fun LandscapePreviewEditorScreen(
    viewModel: PreviewEditorViewModel,
    timelineContent: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    permissionCoordinator: SequentialPermissionCoordinator = remember { SequentialPermissionCoordinator() },
) {
    val uiState by viewModel.uiState.collectAsState()

    // Automatic one-by-one native Android system permission dialogs on startup (zero separate screen)
    AutoSequentialPermissionLauncher(coordinator = permissionCoordinator)

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(RornNeonPalette.PureBlack),
    ) {
        // Upper Studio Band: Maximized Preview Canvas + Transparent Preset Overlay + Slim Neon Rail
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
                    modifier = Modifier.fillMaxSize(),
                )

                if (uiState.liveOptionsVisible) {
                    TransparentLiveOptionsOverlay(
                        selectedPresetId = uiState.selectedPresetId,
                        onSelectPreset = viewModel::selectColorPreset,
                        onClose = viewModel::closeLiveOptionsOverlay,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }
            }

            if (!uiState.previewMaximized) {
                DockedNeonPreviewRail(
                    isPlaying = uiState.isPlaying,
                    snapEnabled = uiState.snapEnabled,
                    looksVisible = uiState.liveOptionsVisible,
                    previewMaximized = uiState.previewMaximized,
                    onTogglePlay = viewModel::togglePlayPause,
                    onToggleSnap = viewModel::toggleSnap,
                    onToggleLooks = viewModel::toggleLiveOptionsOverlay,
                    onResetTransform = viewModel::resetSelectedTransform,
                    onToggleMaximize = viewModel::togglePreviewMaximized,
                )
            }
        }

        // Compact Docked Transport Scrub Bar (#000000 surface, #00FFFF thumb)
        CompactTransportBar(
            positionMs = uiState.positionMs,
            durationMs = uiState.durationMs.coerceAtLeast(1L),
            isPlaying = uiState.isPlaying,
            previewMaximized = uiState.previewMaximized,
            onTogglePlay = viewModel::togglePlayPause,
            onScrub = { posMs -> viewModel.seekTo(posMs, isInteractiveScrub = true) },
            onScrubFinished = { posMs -> viewModel.seekTo(posMs, isInteractiveScrub = false) },
            onToggleMaximize = viewModel::togglePreviewMaximized,
        )

        // Docked Multi-Track Timeline Strip (stays ultra-compact when maximized)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(if (uiState.previewMaximized) 92.dp else 118.dp)
                .background(RornNeonPalette.StudioVoid)
                .border(width = 1.dp, color = RornNeonPalette.DockBorder),
        ) {
            timelineContent()
        }
    }
}

@Composable
private fun DockedNeonPreviewRail(
    isPlaying: Boolean,
    snapEnabled: Boolean,
    looksVisible: Boolean,
    previewMaximized: Boolean,
    onTogglePlay: () -> Unit,
    onToggleSnap: () -> Unit,
    onToggleLooks: () -> Unit,
    onResetTransform: () -> Unit,
    onToggleMaximize: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(68.dp)
            .fillMaxHeight()
            .background(RornNeonPalette.StudioVoid)
            .border(width = 1.dp, color = RornNeonPalette.DockBorder)
            .padding(vertical = 8.dp, horizontal = 6.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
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
            label = "SNAP",
            active = snapEnabled,
            onClick = onToggleSnap,
        )
        NeonRailChip(
            label = "FIT",
            active = false,
            onClick = onResetTransform,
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
    onTogglePlay: () -> Unit,
    onScrub: (Long) -> Unit,
    onScrubFinished: (Long) -> Unit,
    onToggleMaximize: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(38.dp)
            .background(RornNeonPalette.PureBlack)
            .border(width = 1.dp, color = RornNeonPalette.DockBorder)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = formatTimecodeMs(positionMs),
            color = RornNeonPalette.NeonCyan,
            fontSize = 11.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Bold,
        )

        Slider(
            value = (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f),
            onValueChange = { frac -> onScrub((frac * durationMs).toLong()) },
            onValueChangeFinished = { onScrubFinished(positionMs) },
            colors = SliderDefaults.colors(
                thumbColor = RornNeonPalette.NeonCyan,
                activeTrackColor = RornNeonPalette.NeonBlue,
                inactiveTrackColor = RornNeonPalette.DockBorder,
            ),
            modifier = Modifier.weight(1f),
        )

        Text(
            text = formatTimecodeMs(durationMs),
            color = RornNeonPalette.HudTextMuted,
            fontSize = 11.sp,
            fontFamily = FontFamily.Monospace,
        )

        if (previewMaximized) {
            NeonRailChip(
                label = if (isPlaying) "PAUSE" else "PLAY",
                active = isPlaying,
                onClick = onTogglePlay,
            )
            NeonRailChip(
                label = "DOCK",
                active = true,
                onClick = onToggleMaximize,
            )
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
            .clip(RoundedCornerShape(8.dp))
            .background(bgColor)
            .border(1.dp, borderColor, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = textColor,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace,
        )
    }
}

private fun formatTimecodeMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    val frames = ((ms % 1000L) * 30L / 1000L).coerceIn(0L, 29L)
    return String.format(Locale.US, "%02d:%02d:%02d", mins, secs, frames)
}
