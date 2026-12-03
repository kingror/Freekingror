package com.rorn.editor.presentation.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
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
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.R
import com.rorn.editor.domain.model.LivePresetOption
import com.rorn.editor.domain.model.PresetFilterCategory
import com.rorn.editor.domain.model.StudioPresetCatalog
import com.rorn.editor.presentation.i18n.labelRes
import com.rorn.editor.presentation.i18n.presetCategoryTagRes
import com.rorn.editor.presentation.i18n.presetDisplayNameRes
import com.rorn.editor.presentation.theme.RornNeonPalette
import kotlin.math.roundToInt

/**
 * Transparent / translucent dark glass options grid hovering cleanly along the bottom of the
 * live OpenGL video preview so editors can:
 * - Filter presets rapidly by category pills (All, Cinema, Film, Vintage)
 * - Blend preset strength live (0%–100%) with zero shader recompilation
 * - Press-and-hold "HOLD BYPASS" to temporarily compare Original vs active grade, snapping back on release.
 */
@Composable
fun TransparentLiveOptionsOverlay(
    selectedPresetId: String,
    selectedCategory: PresetFilterCategory,
    presetIntensity: Float,
    isBypassing: Boolean,
    splitWipeEnabled: Boolean = false,
    presets: List<LivePresetOption> = StudioPresetCatalog.PRESETS,
    onSelectCategory: (PresetFilterCategory) -> Unit,
    onSelectPreset: (LivePresetOption) -> Unit,
    onIntensityChanged: (Float) -> Unit,
    onHoldBypassChanged: (Boolean) -> Unit,
    onToggleSplitWipe: () -> Unit = {},
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    DisposableEffect(Unit) {
        onDispose {
            onHoldBypassChanged(false)
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.44f))
            .border(
                width = 1.dp,
                color = RornNeonPalette.NeonBlue.copy(alpha = 0.45f),
                shape = RoundedCornerShape(14.dp),
            )
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Header Row: Category Pills + A/B Wipe + Hold-to-Compare Bypass + Close
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PresetFilterCategory.entries.forEach { category ->
                    val active = category == selectedCategory
                    Text(
                        text = stringResource(category.labelRes()).uppercase(),
                        color = if (active) RornNeonPalette.PureBlack else RornNeonPalette.HudTextPrimary,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(
                                if (active) RornNeonPalette.NeonCyan
                                else RornNeonPalette.PureBlack.copy(alpha = 0.55f),
                            )
                            .border(
                                width = 1.dp,
                                color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                                shape = RoundedCornerShape(6.dp),
                            )
                            .clickable { onSelectCategory(category) }
                            .padding(horizontal = 7.dp, vertical = 3.dp),
                    )
                }
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.look_ab_wipe),
                    color = if (splitWipeEnabled) RornNeonPalette.PureBlack else RornNeonPalette.NeonBlue,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(
                            if (splitWipeEnabled) RornNeonPalette.NeonBlue
                            else RornNeonPalette.PureBlack.copy(alpha = 0.55f),
                        )
                        .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.7f), RoundedCornerShape(6.dp))
                        .clickable(onClick = onToggleSplitWipe)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )

                // Hold-to-compare Original / Bypass pill
                Text(
                    text = stringResource(
                        if (isBypassing) R.string.look_original_active
                        else R.string.look_hold_bypass,
                    ),
                    color = if (isBypassing) RornNeonPalette.PureBlack else RornNeonPalette.NeonCyan,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(
                            if (isBypassing) RornNeonPalette.NeonCyan
                            else RornNeonPalette.PureBlack.copy(alpha = 0.55f),
                        )
                        .border(1.dp, RornNeonPalette.NeonCyan.copy(alpha = 0.65f), RoundedCornerShape(6.dp))
                        .pointerInput(Unit) {
                            awaitEachGesture {
                                awaitFirstDown(requireUnconsumed = false)
                                onHoldBypassChanged(true)
                                try {
                                    waitForUpOrCancellation()
                                } finally {
                                    onHoldBypassChanged(false)
                                }
                            }
                        }
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )

                Text(
                    text = stringResource(R.string.action_close),
                    color = RornNeonPalette.HudTextPrimary,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(RornNeonPalette.PureBlack.copy(alpha = 0.55f))
                        .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                        .clickable(onClick = onClose)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }

        // Compact Transparent Strength / Intensity Slider (0%–100%) when a look is active
        AnimatedVisibility(visible = selectedPresetId != "none") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(26.dp)
                    .padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = stringResource(R.string.look_strength),
                    color = RornNeonPalette.NeonBlue,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                )
                Slider(
                    value = presetIntensity.coerceIn(0f, 1f),
                    onValueChange = onIntensityChanged,
                    colors = SliderDefaults.colors(
                        thumbColor = RornNeonPalette.NeonCyan,
                        activeTrackColor = RornNeonPalette.NeonCyan,
                        inactiveTrackColor = RornNeonPalette.DockBorder.copy(alpha = 0.7f),
                    ),
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "${(presetIntensity * 100f).roundToInt()}%",
                    color = RornNeonPalette.NeonCyan,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                )
            }
        }

        // Preset Cards Carousel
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
                            .height(24.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(
                                Brush.linearGradient(
                                    colors = listOf(
                                        Color(preset.accentHex).copy(alpha = 0.72f),
                                        RornNeonPalette.PureBlack.copy(alpha = 0.85f),
                                    ),
                                ),
                            ),
                    ) {
                        Text(
                            text = stringResource(presetCategoryTagRes(preset.id)),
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
                        text = stringResource(presetDisplayNameRes(preset.id)),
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
