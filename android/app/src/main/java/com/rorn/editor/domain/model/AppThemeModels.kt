package com.rorn.editor.domain.model

/**
 * Commercially configurable RORN Studio visual themes.
 * Pure Black Neon remains the core default identity (#000000 + #00FFFF / #00F3FF).
 */
enum class RornThemeId(
    val displayName: String,
    val subtitle: String,
) {
    PURE_BLACK_NEON(
        displayName = "Pure Black",
        subtitle = "#000000 AMOLED · Neon Cyan & Blue",
    ),
    MIDNIGHT_SLATE(
        displayName = "Midnight Slate",
        subtitle = "Deep Slate · Ice Cyan & Steel Blue",
    ),
    HIGH_CONTRAST(
        displayName = "High Contrast",
        subtitle = "Pitch Black · High-Legibility Cyan & White",
    ),
    ;

    companion object {
        fun fromStored(raw: String?): RornThemeId {
            return entries.firstOrNull { it.name == raw } ?: PURE_BLACK_NEON
        }
    }
}

data class RornThemeColorTokens(
    val id: RornThemeId,
    val pureBlackHex: Long,
    val studioVoidHex: Long,
    val dockBorderHex: Long,
    val neonCyanHex: Long,
    val neonBlueHex: Long,
    val neonCyanGlowHex: Long,
    val neonBlueGlowHex: Long,
    val hudTextPrimaryHex: Long,
    val hudTextMutedHex: Long,
)

object RornThemeCatalog {
    val PURE_BLACK_NEON = RornThemeColorTokens(
        id = RornThemeId.PURE_BLACK_NEON,
        pureBlackHex = 0xFF000000,
        studioVoidHex = 0xFF05070B,
        dockBorderHex = 0xFF14212E,
        neonCyanHex = 0xFF00FFFF,
        neonBlueHex = 0xFF00F3FF,
        neonCyanGlowHex = 0x4000FFFF,
        neonBlueGlowHex = 0x3300F3FF,
        hudTextPrimaryHex = 0xFFF3F6FA,
        hudTextMutedHex = 0xFF8CA3B8,
    )

    val MIDNIGHT_SLATE = RornThemeColorTokens(
        id = RornThemeId.MIDNIGHT_SLATE,
        pureBlackHex = 0xFF090E17,
        studioVoidHex = 0xFF101826,
        dockBorderHex = 0xFF233248,
        neonCyanHex = 0xFF38BDF8,
        neonBlueHex = 0xFF60A5FA,
        neonCyanGlowHex = 0x4038BDF8,
        neonBlueGlowHex = 0x3360A5FA,
        hudTextPrimaryHex = 0xFFF1F5F9,
        hudTextMutedHex = 0xFF94A3B8,
    )

    val HIGH_CONTRAST = RornThemeColorTokens(
        id = RornThemeId.HIGH_CONTRAST,
        pureBlackHex = 0xFF000000,
        studioVoidHex = 0xFF000000,
        dockBorderHex = 0xFF00F3FF,
        neonCyanHex = 0xFF00FFFF,
        neonBlueHex = 0xFFFFFFFF,
        neonCyanGlowHex = 0x5500FFFF,
        neonBlueGlowHex = 0x40FFFFFF,
        hudTextPrimaryHex = 0xFFFFFFFF,
        hudTextMutedHex = 0xFFCBD5E1,
    )

    val ALL: List<RornThemeColorTokens> = listOf(
        PURE_BLACK_NEON,
        MIDNIGHT_SLATE,
        HIGH_CONTRAST,
    )

    fun tokensFor(id: RornThemeId): RornThemeColorTokens = when (id) {
        RornThemeId.PURE_BLACK_NEON -> PURE_BLACK_NEON
        RornThemeId.MIDNIGHT_SLATE -> MIDNIGHT_SLATE
        RornThemeId.HIGH_CONTRAST -> HIGH_CONTRAST
    }
}
