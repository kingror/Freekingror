package com.rorn.editor.presentation.theme

import androidx.compose.ui.graphics.Color

/**
 * High-contrast RORN Studio color palette optimized for OLED/AMOLED landscape editing:
 * - Pure Black (#000000) preview & dock surfaces eliminate visual haze around video edges.
 * - Neon Cyan (#00FFFF) and Neon Blue (#00F3FF) distinguish selection boxes, handles,
 *   magnetic alignment guides, and active HUD indicators.
 */
object RornNeonPalette {
    val PureBlack = Color(0xFF000000)
    val StudioVoid = Color(0xFF05070B)
    val DockBorder = Color(0xFF14212E)

    val NeonCyan = Color(0xFF00FFFF)
    val NeonBlue = Color(0xFF00F3FF)
    val NeonCyanGlow = Color(0x4000FFFF)
    val NeonBlueGlow = Color(0x3300F3FF)

    val HudTextPrimary = Color(0xFFF3F6FA)
    val HudTextMuted = Color(0xFF8CA3B8)
}
