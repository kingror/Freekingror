package com.rorn.editor.presentation.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import com.rorn.editor.domain.model.RornThemeCatalog
import com.rorn.editor.domain.model.RornThemeColorTokens
import com.rorn.editor.domain.model.RornThemeId

@Immutable
data class RornThemeColors(
    val themeId: RornThemeId,
    val pureBlack: Color,
    val studioVoid: Color,
    val dockBorder: Color,
    val neonCyan: Color,
    val neonBlue: Color,
    val neonCyanGlow: Color,
    val neonBlueGlow: Color,
    val hudTextPrimary: Color,
    val hudTextMuted: Color,
) {
    companion object {
        fun fromTokens(tokens: RornThemeColorTokens): RornThemeColors = RornThemeColors(
            themeId = tokens.id,
            pureBlack = Color(tokens.pureBlackHex),
            studioVoid = Color(tokens.studioVoidHex),
            dockBorder = Color(tokens.dockBorderHex),
            neonCyan = Color(tokens.neonCyanHex),
            neonBlue = Color(tokens.neonBlueHex),
            neonCyanGlow = Color(tokens.neonCyanGlowHex),
            neonBlueGlow = Color(tokens.neonBlueGlowHex),
            hudTextPrimary = Color(tokens.hudTextPrimaryHex),
            hudTextMuted = Color(tokens.hudTextMutedHex),
        )
    }
}

/**
 * Unified Compose ThemeContext managing active studio theme ('Pure Black' default,
 * 'Midnight Slate', 'High Contrast'), dynamic colors, and reactive theme switching.
 */
@Immutable
data class ThemeContext(
    val themeId: RornThemeId,
    val availableThemes: List<RornThemeId>,
    val colors: RornThemeColors,
    val setTheme: (RornThemeId) -> Unit,
) {
    val isPureBlack: Boolean get() = themeId == RornThemeId.PURE_BLACK_NEON
    val isMidnightSlate: Boolean get() = themeId == RornThemeId.MIDNIGHT_SLATE
    val isHighContrast: Boolean get() = themeId == RornThemeId.HIGH_CONTRAST
}

val LocalRornTheme = compositionLocalOf {
    RornThemeColors.fromTokens(RornThemeCatalog.PURE_BLACK_NEON)
}

val LocalThemeContext = compositionLocalOf {
    ThemeContext(
        themeId = RornThemeId.PURE_BLACK_NEON,
        availableThemes = RornThemeId.entries,
        colors = RornThemeColors.fromTokens(RornThemeCatalog.PURE_BLACK_NEON),
        setTheme = {},
    )
}

/**
 * Reactive RORN Studio color palette backed by Compose snapshot state.
 * Keeps existing OpenGL canvas overlays, timeline rails, and Compose controls
 * synchronized with [ThemeContext] without causing GL reallocations.
 */
object RornNeonPalette {
    var activeColors: RornThemeColors by mutableStateOf(
        RornThemeColors.fromTokens(RornThemeCatalog.PURE_BLACK_NEON),
    )
        private set

    fun applyTheme(themeId: RornThemeId) {
        val next = RornThemeColors.fromTokens(RornThemeCatalog.tokensFor(themeId))
        if (activeColors.themeId != next.themeId) {
            activeColors = next
        }
    }

    val PureBlack: Color get() = activeColors.pureBlack
    val StudioVoid: Color get() = activeColors.studioVoid
    val DockBorder: Color get() = activeColors.dockBorder

    val NeonCyan: Color get() = activeColors.neonCyan
    val NeonBlue: Color get() = activeColors.neonBlue
    val NeonCyanGlow: Color get() = activeColors.neonCyanGlow
    val NeonBlueGlow: Color get() = activeColors.neonBlueGlow

    val HudTextPrimary: Color get() = activeColors.hudTextPrimary
    val HudTextMuted: Color get() = activeColors.hudTextMuted
}

@Composable
fun RornStudioTheme(
    themeId: RornThemeId,
    onSelectTheme: (RornThemeId) -> Unit = {},
    content: @Composable () -> Unit,
) {
    val paletteColors = remember(themeId) {
        RornThemeColors.fromTokens(RornThemeCatalog.tokensFor(themeId))
    }
    val themeContext = remember(themeId, paletteColors, onSelectTheme) {
        ThemeContext(
            themeId = themeId,
            availableThemes = RornThemeId.entries,
            colors = paletteColors,
            setTheme = onSelectTheme,
        )
    }
    SideEffect {
        RornNeonPalette.applyTheme(themeId)
    }
    val materialScheme = darkColorScheme(
        primary = paletteColors.neonCyan,
        secondary = paletteColors.neonBlue,
        background = paletteColors.pureBlack,
        surface = paletteColors.studioVoid,
        onPrimary = paletteColors.pureBlack,
        onSecondary = paletteColors.pureBlack,
        onBackground = paletteColors.hudTextPrimary,
        onSurface = paletteColors.hudTextPrimary,
        outline = paletteColors.dockBorder,
    )
    CompositionLocalProvider(
        LocalRornTheme provides paletteColors,
        LocalThemeContext provides themeContext,
    ) {
        MaterialTheme(
            colorScheme = materialScheme,
            content = content,
        )
    }
}
