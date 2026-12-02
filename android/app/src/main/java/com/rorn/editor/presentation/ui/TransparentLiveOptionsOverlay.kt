package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.domain.model.LivePresetOption
import com.rorn.editor.domain.model.StudioPresetCatalog
import com.rorn.editor.presentation.theme.RornNeonPalette

/**
 * Transparent / translucent dark glass options grid hovering cleanly along the bottom of the
 * live OpenGL video preview so editors can tap rapidly between LUTs & grades while playback runs.
 */
@Composable
fun TransparentLiveOptionsOverlay(
    selectedPresetId: String,
    presets: List<LivePresetOption> = StudioPresetCatalog.PRESETS,
    onSelectPreset: (LivePresetOption) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.42f))
            .border(
                width = 1.dp,
                color = RornNeonPalette.NeonBlue.copy(alpha = 0.42f),
                shape = RoundedCornerShape(14.dp),
            )
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "LIVE LOOKS · TAP TO COMPARE",
                color = RornNeonPalette.NeonCyan,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
            )
            Text(
                text = "CLOSE",
                color = RornNeonPalette.HudTextPrimary,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(RornNeonPalette.PureBlack.copy(alpha = 0.5f))
                    .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                    .clickable(onClick = onClose)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }

        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(horizontal = 2.dp),
        ) {
            items(presets, key = { it.id }) { preset ->
                val isSelected = preset.id == selectedPresetId
                val borderColor = if (isSelected) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder
                val cardBg = if (isSelected) {
                    RornNeonPalette.NeonCyan.copy(alpha = 0.16f)
                } else {
                    RornNeonPalette.PureBlack.copy(alpha = 0.46f)
                }

                Column(
                    modifier = Modifier
                        .width(96.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(cardBg)
                        .border(if (isSelected) 1.5.dp else 1.dp, borderColor, RoundedCornerShape(10.dp))
                        .clickable { onSelectPreset(preset) }
                        .padding(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(26.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(
                                Brush.linearGradient(
                                    colors = listOf(
                                        Color(preset.accentHex).copy(alpha = 0.72f),
                                        RornNeonPalette.PureBlack.copy(alpha = 0.85f),
                                    ),
                                )
                            ),
                    ) {
                        Text(
                            text = preset.category,
                            color = RornNeonPalette.HudTextPrimary,
                            fontSize = 8.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .background(RornNeonPalette.PureBlack.copy(alpha = 0.65f))
                                .padding(horizontal = 4.dp, vertical = 1.dp),
                        )
                    }
                    Text(
                        text = preset.name,
                        color = if (isSelected) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
