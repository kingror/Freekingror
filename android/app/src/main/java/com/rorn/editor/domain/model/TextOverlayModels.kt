package com.rorn.editor.domain.model

enum class RornFontFamily(val label: String, val systemName: String, val bold: Boolean, val italic: Boolean) {
    CLEAN_SANS("Clean Sans", "sans-serif", bold = false, italic = false),
    BOLD_DISPLAY("Bold Display", "sans-serif-black", bold = true, italic = false),
    CONDENSED_CINEMA("Cinema Cond", "sans-serif-condensed", bold = true, italic = false),
    MONOSPACE_TECH("Mono Tech", "monospace", bold = true, italic = false),
    SERIF_EDITORIAL("Serif Edit", "serif", bold = false, italic = false),
    NEON_ITALIC("Neon Italic", "sans-serif-medium", bold = true, italic = true),
}

enum class TextAlignment(val label: String) {
    LEFT("Left"),
    CENTER("Center"),
    RIGHT("Right"),
}

/**
 * Customizable typography & backing style persisted cleanly per text overlay layer in Room DB
 * and rendered identically in live OpenGL ES preview and final Media3 export.
 */
data class TextOverlayStyle(
    val text: String = "RORN STUDIO",
    val fontFamily: RornFontFamily = RornFontFamily.CLEAN_SANS,
    val fontSizeSp: Float = 34f,
    val textColorHex: Long = 0xFFF3F6FA,
    val strokeColorHex: Long = 0xFF000000,
    val strokeWidthDp: Float = 2.5f,
    val shadowEnabled: Boolean = true,
    val shadowRadiusDp: Float = 6f,
    val shadowColorHex: Long = 0xCC00FFFF,
    val backingPillEnabled: Boolean = true,
    val backingPillColorHex: Long = 0xCC000000,
    val alignment: TextAlignment = TextAlignment.CENTER,
    val letterSpacingEm: Float = 0.04f,
)
