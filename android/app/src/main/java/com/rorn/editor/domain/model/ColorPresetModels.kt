package com.rorn.editor.domain.model

/**
 * Real-time GPU grading preset selectable in the transparent live-preview options overlay.
 */
data class ColorGradeSpec(
    val lutId: String = "none",
    val exposure: Float = 1.0f,
    val contrast: Float = 1.0f,
    val saturation: Float = 1.0f,
    val lutIntensity: Float = 1.0f,
)

data class LivePresetOption(
    val id: String,
    val name: String,
    val category: String,
    val accentHex: Long,
    val grade: ColorGradeSpec,
)

object StudioPresetCatalog {
    val PRESETS: List<LivePresetOption> = listOf(
        LivePresetOption(
            id = "none",
            name = "Original",
            category = "Natural",
            accentHex = 0xFF9CA3AF,
            grade = ColorGradeSpec(lutId = "none", exposure = 1.0f, contrast = 1.0f, saturation = 1.0f, lutIntensity = 0f),
        ),
        LivePresetOption(
            id = "rec709",
            name = "Rec.709 Natural",
            category = "Broadcast",
            accentHex = 0xFF00F3FF,
            grade = ColorGradeSpec(lutId = "rec709", exposure = 1.02f, contrast = 1.08f, saturation = 1.06f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "teal_orange",
            name = "Teal & Orange",
            category = "Cinema",
            accentHex = 0xFF00FFFF,
            grade = ColorGradeSpec(lutId = "teal_orange", exposure = 1.04f, contrast = 1.15f, saturation = 1.18f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "kodak_2383",
            name = "Kodak 2383 Print",
            category = "Film",
            accentHex = 0xFFF59E0B,
            grade = ColorGradeSpec(lutId = "kodak_2383", exposure = 1.02f, contrast = 1.20f, saturation = 1.04f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "fuji_eterna",
            name = "Fuji Eterna Soft",
            category = "Film",
            accentHex = 0xFF34D399,
            grade = ColorGradeSpec(lutId = "fuji_eterna", exposure = 1.05f, contrast = 0.94f, saturation = 0.90f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "night_steel",
            name = "Night Steel",
            category = "Moody",
            accentHex = 0xFF38BDF8,
            grade = ColorGradeSpec(lutId = "night_steel", exposure = 0.96f, contrast = 1.16f, saturation = 0.85f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "cyber_neon",
            name = "Cyber Neon",
            category = "Cyberpunk",
            accentHex = 0xFF00FFFF,
            grade = ColorGradeSpec(lutId = "cyber_neon", exposure = 1.05f, contrast = 1.22f, saturation = 1.28f, lutIntensity = 1.0f),
        ),
    )

    fun findById(id: String): LivePresetOption =
        PRESETS.firstOrNull { it.id == id } ?: PRESETS.first()
}
