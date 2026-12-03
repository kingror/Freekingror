package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.R
import com.rorn.editor.domain.model.EditUrgency
import com.rorn.editor.domain.model.RornFontFamily
import com.rorn.editor.domain.model.TextAlignment
import com.rorn.editor.domain.model.TextOverlayStyle
import com.rorn.editor.presentation.i18n.labelRes
import com.rorn.editor.presentation.i18n.shortCodeRes
import com.rorn.editor.presentation.theme.RornNeonPalette
import kotlin.math.roundToInt

/**
 * Translucent Pure-Black + Neon Cyan/Blue overlay for live Text Fonts & Styles editing:
 * - Direct live text editing & + NEW TEXT layer creation
 * - 6 font families (Clean Sans, Bold Display, Condensed Cinema, Mono Tech, Serif Editorial, Neon Italic)
 * - Size, Alignment, Color Swatches, Stroke, Neon Glow Drop Shadow, and Translucent Black Pill backing.
 */
@Composable
fun TextStyleEditorOverlay(
    textStyle: TextOverlayStyle?,
    onAddTextLayer: () -> Unit,
    onUpdateTextStyle: (TextOverlayStyle, EditUrgency) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(max = 198.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.74f))
            .border(1.dp, RornNeonPalette.NeonCyan.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Header Row: Title + Add New Text + Close
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(R.string.text_editor_title),
                color = RornNeonPalette.NeonCyan,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                TextStylePill(
                    label = stringResource(R.string.text_editor_add),
                    active = true,
                    onClick = onAddTextLayer,
                )
                TextStylePill(
                    label = stringResource(R.string.action_close),
                    active = false,
                    onClick = onClose,
                )
            }
        }

        if (textStyle == null) {
            Text(
                text = stringResource(R.string.text_editor_empty_hint),
                color = RornNeonPalette.HudTextMuted,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
            )
            return@Column
        }

        // Row 1: Live Text Field + Alignment Pills
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicTextField(
                value = textStyle.text,
                onValueChange = { updatedText ->
                    onUpdateTextStyle(textStyle.copy(text = updatedText), EditUrgency.CONTINUOUS)
                },
                singleLine = true,
                cursorBrush = SolidColor(RornNeonPalette.NeonCyan),
                textStyle = TextStyle(
                    color = RornNeonPalette.HudTextPrimary,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                ),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(6.dp))
                    .background(RornNeonPalette.PureBlack)
                    .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.6f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            )

            TextAlignment.entries.forEach { align ->
                TextStylePill(
                    label = stringResource(align.shortCodeRes()),
                    active = textStyle.alignment == align,
                    onClick = {
                        onUpdateTextStyle(textStyle.copy(alignment = align), EditUrgency.MAJOR)
                    },
                )
            }
        }

        // Row 2: 6 RornFontFamily Pills
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(RornFontFamily.entries, key = { it.name }) { family ->
                TextStylePill(
                    label = stringResource(family.labelRes()).uppercase(),
                    active = textStyle.fontFamily == family,
                    onClick = {
                        onUpdateTextStyle(textStyle.copy(fontFamily = family), EditUrgency.MAJOR)
                    },
                )
            }
        }

        // Row 3: Color Swatches + Style Effect Toggles + Font Size Slider
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TEXT_COLOR_SWATCHES.forEach { colorHex ->
                val selected = textStyle.textColorHex == colorHex
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .background(Color(colorHex))
                        .border(
                            width = if (selected) 2.dp else 1.dp,
                            color = if (selected) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                            shape = CircleShape,
                        )
                        .clickable {
                            onUpdateTextStyle(textStyle.copy(textColorHex = colorHex), EditUrgency.MAJOR)
                        },
                )
            }

            TextStylePill(
                label = stringResource(R.string.text_pill_stroke),
                active = textStyle.strokeWidthDp > 0.1f,
                onClick = {
                    val nextW = if (textStyle.strokeWidthDp > 0.1f) 0f else 2.5f
                    onUpdateTextStyle(textStyle.copy(strokeWidthDp = nextW), EditUrgency.MAJOR)
                },
            )
            TextStylePill(
                label = stringResource(R.string.text_pill_glow),
                active = textStyle.shadowEnabled,
                onClick = {
                    onUpdateTextStyle(
                        textStyle.copy(shadowEnabled = !textStyle.shadowEnabled),
                        EditUrgency.MAJOR,
                    )
                },
            )
            TextStylePill(
                label = stringResource(R.string.text_pill_pill),
                active = textStyle.backingPillEnabled,
                onClick = {
                    onUpdateTextStyle(
                        textStyle.copy(backingPillEnabled = !textStyle.backingPillEnabled),
                        EditUrgency.MAJOR,
                    )
                },
            )
        }

        // Row 4: Font Size & Letter Spacing Sliders
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(24.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = stringResource(R.string.text_size_fmt, textStyle.fontSizeSp.roundToInt()),
                    color = RornNeonPalette.NeonBlue,
                    fontSize = 8.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
                Slider(
                    value = ((textStyle.fontSizeSp - 16f) / 56f).coerceIn(0f, 1f),
                    onValueChange = { frac ->
                        val nextSize = (16f + frac * 56f).coerceIn(16f, 72f)
                        onUpdateTextStyle(textStyle.copy(fontSizeSp = nextSize), EditUrgency.CONTINUOUS)
                    },
                    colors = SliderDefaults.colors(
                        thumbColor = RornNeonPalette.NeonCyan,
                        activeTrackColor = RornNeonPalette.NeonCyan,
                        inactiveTrackColor = RornNeonPalette.DockBorder,
                    ),
                    modifier = Modifier.weight(1f),
                )
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(24.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = stringResource(R.string.text_track_fmt, (textStyle.letterSpacingEm * 100f).roundToInt()),
                    color = RornNeonPalette.NeonBlue,
                    fontSize = 8.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
                Slider(
                    value = ((textStyle.letterSpacingEm + 0.04f) / 0.34f).coerceIn(0f, 1f),
                    onValueChange = { frac ->
                        val nextTrack = (-0.04f + frac * 0.34f).coerceIn(-0.04f, 0.30f)
                        onUpdateTextStyle(
                            textStyle.copy(letterSpacingEm = nextTrack),
                            EditUrgency.CONTINUOUS,
                        )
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
    }
}

@Composable
private fun TextStylePill(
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
            .padding(horizontal = 7.dp, vertical = 4.dp),
    )
}

private val TEXT_COLOR_SWATCHES = listOf(
    0xFFF3F6FA, // Clean Studio White
    0xFF00FFFF, // Neon Cyan
    0xFF00F3FF, // Neon Blue
    0xFFFFB703, // Film Amber
    0xFFFF4D6D, // Studio Coral
)
