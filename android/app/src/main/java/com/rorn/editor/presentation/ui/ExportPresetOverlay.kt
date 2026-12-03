package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.R
import com.rorn.editor.domain.math.ExportStorageEstimator
import com.rorn.editor.domain.model.ExportJobState
import com.rorn.editor.domain.model.ExportPresetCatalog
import com.rorn.editor.domain.model.ExportPresetProfile
import com.rorn.editor.domain.model.ExportProfileId
import com.rorn.editor.presentation.i18n.subtitleRes
import com.rorn.editor.presentation.i18n.titleRes
import com.rorn.editor.presentation.theme.RornNeonPalette

/**
 * Pure-black (#000000) translucent Export Preset Profile selector & Media3 Transformer progress HUD.
 */
@Composable
fun ExportPresetOverlay(
    selectedProfile: ExportPresetProfile,
    exportJobState: ExportJobState,
    onSelectProfile: (ExportProfileId) -> Unit,
    onStartExport: () -> Unit,
    onCancelExport: () -> Unit,
    onDismissResult: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val selectedProfileTitle = stringResource(selectedProfile.id.titleRes())

    Column(
        modifier = modifier
            .fillMaxWidth(0.72f)
            .clip(RoundedCornerShape(14.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.90f))
            .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.6f), RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(R.string.export_title),
                color = RornNeonPalette.NeonCyan,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
            )
            Text(
                text = stringResource(R.string.action_close),
                color = RornNeonPalette.HudTextPrimary,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(RornNeonPalette.StudioVoid)
                    .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                    .clickable(onClick = onClose)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ExportPresetCatalog.PROFILES.forEach { profile ->
                val isSelected = profile.id == selectedProfile.id
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            if (isSelected) RornNeonPalette.NeonCyan.copy(alpha = 0.14f)
                            else RornNeonPalette.StudioVoid,
                        )
                        .border(
                            width = if (isSelected) 1.5.dp else 1.dp,
                            color = if (isSelected) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                            shape = RoundedCornerShape(10.dp),
                        )
                        .clickable(enabled = exportJobState !is ExportJobState.Exporting) {
                            onSelectProfile(profile.id)
                        }
                        .padding(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = stringResource(profile.id.titleRes()),
                        color = if (isSelected) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = stringResource(profile.id.subtitleRes()),
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }
        }

        when (exportJobState) {
            is ExportJobState.Idle -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                ) {
                    Text(
                        text = stringResource(
                            R.string.export_button_fmt,
                            selectedProfileTitle.uppercase(),
                        ),
                        color = RornNeonPalette.PureBlack,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(RornNeonPalette.NeonCyan)
                            .clickable(onClick = onStartExport)
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                    )
                }
            }
            is ExportJobState.Exporting -> {
                val activeProfileTitle = stringResource(exportJobState.profile.id.titleRes())
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = stringResource(
                                R.string.export_rendering_fmt,
                                activeProfileTitle.uppercase(),
                                exportJobState.progressPercent,
                            ),
                            color = RornNeonPalette.NeonBlue,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(R.string.action_cancel),
                            color = RornNeonPalette.HudTextPrimary,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                                .clickable(onClick = onCancelExport)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                    LinearProgressIndicator(
                        progress = { exportJobState.progressPercent / 100f },
                        color = RornNeonPalette.NeonCyan,
                        trackColor = RornNeonPalette.DockBorder,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
            is ExportJobState.Completed -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(
                            R.string.export_saved_fmt,
                            exportJobState.outputPath.substringAfterLast('/'),
                        ),
                        color = RornNeonPalette.NeonCyan,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = stringResource(R.string.action_done),
                        color = RornNeonPalette.PureBlack,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(RornNeonPalette.NeonCyan)
                            .clickable(onClick = onDismissResult)
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            is ExportJobState.InsufficientStorage -> {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = stringResource(
                            R.string.export_low_storage_fmt,
                            ExportStorageEstimator.formatSizeReadable(exportJobState.requiredBytes),
                            ExportStorageEstimator.formatSizeReadable(exportJobState.availableBytes),
                        ),
                        color = RornNeonPalette.NeonCyan,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    ) {
                        if (exportJobState.profile.id != ExportProfileId.FAST_DRAFT) {
                            Text(
                                text = stringResource(R.string.export_use_fast_draft),
                                color = RornNeonPalette.PureBlack,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(RornNeonPalette.NeonCyan)
                                    .clickable {
                                        onSelectProfile(ExportProfileId.FAST_DRAFT)
                                        onDismissResult()
                                    }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                        Text(
                            text = stringResource(R.string.action_dismiss),
                            color = RornNeonPalette.HudTextPrimary,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                                .clickable(onClick = onDismissResult)
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }
            }
            is ExportJobState.Failed -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = exportJobState.message,
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 10.sp,
                    )
                    Text(
                        text = stringResource(R.string.action_retry),
                        color = RornNeonPalette.NeonCyan,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .border(1.dp, RornNeonPalette.NeonCyan, RoundedCornerShape(6.dp))
                            .clickable(onClick = onStartExport)
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
}
