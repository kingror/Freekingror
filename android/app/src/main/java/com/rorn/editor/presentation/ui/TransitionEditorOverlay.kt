package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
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
import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.EditUrgency
import com.rorn.editor.domain.model.TransitionEasing
import com.rorn.editor.domain.model.TransitionPhaseStyle
import com.rorn.editor.domain.model.TransitionType
import com.rorn.editor.presentation.i18n.labelRes
import com.rorn.editor.presentation.theme.RornNeonPalette
import kotlin.math.roundToLong

/**
 * Translucent Pure-Black + Neon Cyan/Blue full-cycle transition configurator floating
 * along the bottom edge of the landscape preview canvas:
 * - Main Transition Type carousel (16 types incl. Cut, Dissolve, Dip Black/Cyan, Slides, Wipes, Zooms, Spin Whip, Glitch Flash)
 * - Independent Entry (In Style + In ms), Hold / Dwell (Hold ms), Exit (Out Style + Out ms), and Easing curve pills.
 */
@Composable
fun TransitionEditorOverlay(
    clipLabel: String,
    transition: ClipTransitionSpec,
    onUpdateTransition: (ClipTransitionSpec, EditUrgency) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(max = 198.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.72f))
            .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Header Row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.trans_header, clipLabel),
                    color = RornNeonPalette.NeonCyan,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
                if (transition.isActive) {
                    Text(
                        text = stringResource(
                            R.string.trans_timing_summary,
                            transition.inDurationMs.toInt(),
                            transition.holdDurationMs.toInt(),
                            transition.outDurationMs.toInt(),
                        ),
                        color = RornNeonPalette.HudTextMuted,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }

            Text(
                text = stringResource(R.string.action_close),
                color = RornNeonPalette.HudTextPrimary,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(RornNeonPalette.PureBlack.copy(alpha = 0.7f))
                    .border(1.dp, RornNeonPalette.DockBorder, RoundedCornerShape(6.dp))
                    .clickable(onClick = onClose)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }

        // Main Transition Type Carousel
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(horizontal = 2.dp),
        ) {
            items(TransitionType.entries, key = { it.name }) { type ->
                val active = transition.type == type
                TransitionPillChip(
                    label = stringResource(type.labelRes()).uppercase(),
                    active = active,
                    onClick = {
                        onUpdateTransition(
                            transition.copy(type = type),
                            EditUrgency.MAJOR,
                        )
                    },
                )
            }
        }

        if (transition.isActive) {
            // In / Out Style Cyclers & Easing Curve Pills
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                item {
                    val inLabel = stringResource(transition.inStyle.labelRes()).uppercase()
                    TransitionPillChip(
                        label = stringResource(R.string.trans_in_style, inLabel),
                        active = transition.inStyle != TransitionPhaseStyle.MATCH_MAIN,
                        onClick = {
                            val entries = TransitionPhaseStyle.entries
                            val next = entries[(transition.inStyle.ordinal + 1) % entries.size]
                            onUpdateTransition(transition.copy(inStyle = next), EditUrgency.MAJOR)
                        },
                    )
                }
                item {
                    val outLabel = stringResource(transition.outStyle.labelRes()).uppercase()
                    TransitionPillChip(
                        label = stringResource(R.string.trans_out_style, outLabel),
                        active = transition.outStyle != TransitionPhaseStyle.MATCH_MAIN,
                        onClick = {
                            val entries = TransitionPhaseStyle.entries
                            val next = entries[(transition.outStyle.ordinal + 1) % entries.size]
                            onUpdateTransition(transition.copy(outStyle = next), EditUrgency.MAJOR)
                        },
                    )
                }
                items(TransitionEasing.entries, key = { it.name }) { easing ->
                    TransitionPillChip(
                        label = stringResource(easing.labelRes()).uppercase(),
                        active = transition.easing == easing,
                        onClick = {
                            onUpdateTransition(transition.copy(easing = easing), EditUrgency.MAJOR)
                        },
                    )
                }
            }

            // Compact Full-Cycle Timing Row: In (ms) | Hold (ms) | Out (ms)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DurationMiniSlider(
                    label = stringResource(R.string.trans_label_in, transition.inDurationMs.toInt()),
                    valueMs = transition.inDurationMs,
                    maxMs = 1_500L,
                    onChange = { ms ->
                        onUpdateTransition(transition.copy(inDurationMs = ms), EditUrgency.CONTINUOUS)
                    },
                    modifier = Modifier.weight(1f),
                )
                DurationMiniSlider(
                    label = stringResource(R.string.trans_label_hold, transition.holdDurationMs.toInt()),
                    valueMs = transition.holdDurationMs,
                    maxMs = 1_200L,
                    onChange = { ms ->
                        onUpdateTransition(transition.copy(holdDurationMs = ms), EditUrgency.CONTINUOUS)
                    },
                    modifier = Modifier.weight(1f),
                )
                DurationMiniSlider(
                    label = stringResource(R.string.trans_label_out, transition.outDurationMs.toInt()),
                    valueMs = transition.outDurationMs,
                    maxMs = 1_500L,
                    onChange = { ms ->
                        onUpdateTransition(transition.copy(outDurationMs = ms), EditUrgency.CONTINUOUS)
                    },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun DurationMiniSlider(
    label: String,
    valueMs: Long,
    maxMs: Long,
    onChange: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.height(26.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = label,
            color = RornNeonPalette.NeonBlue,
            fontSize = 8.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Bold,
        )
        Slider(
            value = (valueMs.toFloat() / maxMs.toFloat()).coerceIn(0f, 1f),
            onValueChange = { frac ->
                val snappedMs = ((frac * maxMs) / 25f).roundToLong() * 25L
                onChange(snappedMs.coerceIn(0L, maxMs))
            },
            colors = SliderDefaults.colors(
                thumbColor = RornNeonPalette.NeonCyan,
                activeTrackColor = RornNeonPalette.NeonCyan,
                inactiveTrackColor = RornNeonPalette.DockBorder,
            ),
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun TransitionPillChip(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Text(
        text = label,
        color = if (active) RornNeonPalette.PureBlack else RornNeonPalette.HudTextPrimary,
        fontSize = 9.sp,
        fontWeight = FontWeight.Bold,
        fontFamily = FontFamily.Monospace,
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(
                if (active) RornNeonPalette.NeonCyan
                else RornNeonPalette.PureBlack.copy(alpha = 0.65f),
            )
            .border(
                width = 1.dp,
                color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                shape = RoundedCornerShape(6.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 4.dp),
    )
}
