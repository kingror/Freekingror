package com.rorn.editor.domain.model

/**
 * Category pills displayed in the Transparent Live-Preview Options Overlay.
 */
enum class PresetFilterCategory(val label: String) {
    ALL("All"),
    CINEMA("Cinema"),
    FILM("Film"),
    VINTAGE("Vintage"),
}

/**
 * Real-time GPU grading preset selectable in the transparent live-preview options overlay.
 */
data class ColorGradeSpec(
    val lutId: String = "none",
    val exposure: Float = 1.0f,
    val contrast: Float = 1.0f,
    val saturation: Float = 1.0f,
    val lutIntensity: Float = 1.0f,
) {
    /**
     * Smoothly blends this grade from neutral Original (0f) to full preset strength (1f)
     * in real time with zero OpenGL shader recompilation.
     */
    fun scaledByIntensity(intensity: Float): ColorGradeSpec {
        val t = intensity.coerceIn(0f, 1f)
        if (lutId == "none" || t <= 0.001f) return ORIGINAL
        return ColorGradeSpec(
            lutId = lutId,
            exposure = 1.0f + (exposure - 1.0f) * t,
            contrast = 1.0f + (contrast - 1.0f) * t,
            saturation = 1.0f + (saturation - 1.0f) * t,
            lutIntensity = (lutIntensity * t).coerceIn(0f, 1f),
        )
    }

    companion object {
        val ORIGINAL = ColorGradeSpec(
            lutId = "none",
            exposure = 1.0f,
            contrast = 1.0f,
            saturation = 1.0f,
            lutIntensity = 0f,
        )
    }
}

data class LivePresetOption(
    val id: String,
    val name: String,
    val category: String,
    val filterCategory: PresetFilterCategory,
    val accentHex: Long,
    val grade: ColorGradeSpec,
)

object StudioPresetCatalog {
    val PRESETS: List<LivePresetOption> = listOf(
        LivePresetOption(
            id = "none",
            name = "Original",
            category = "Natural",
            filterCategory = PresetFilterCategory.ALL,
            accentHex = 0xFF9CA3AF,
            grade = ColorGradeSpec.ORIGINAL,
        ),
        LivePresetOption(
            id = "rec709",
            name = "Rec.709 Natural",
            category = "Cinema",
            filterCategory = PresetFilterCategory.CINEMA,
            accentHex = 0xFF00F3FF,
            grade = ColorGradeSpec(lutId = "rec709", exposure = 1.02f, contrast = 1.08f, saturation = 1.06f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "teal_orange",
            name = "Teal & Orange",
            category = "Cinema",
            filterCategory = PresetFilterCategory.CINEMA,
            accentHex = 0xFF00FFFF,
            grade = ColorGradeSpec(lutId = "teal_orange", exposure = 1.04f, contrast = 1.15f, saturation = 1.18f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "night_steel",
            name = "Night Steel",
            category = "Cinema",
            filterCategory = PresetFilterCategory.CINEMA,
            accentHex = 0xFF38BDF8,
            grade = ColorGradeSpec(lutId = "night_steel", exposure = 0.96f, contrast = 1.16f, saturation = 0.85f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "cyber_neon",
            name = "Cyber Neon",
            category = "Cinema",
            filterCategory = PresetFilterCategory.CINEMA,
            accentHex = 0xFF00FFFF,
            grade = ColorGradeSpec(lutId = "cyber_neon", exposure = 1.05f, contrast = 1.22f, saturation = 1.28f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "kodak_2383",
            name = "Kodak 2383 Print",
            category = "Film",
            filterCategory = PresetFilterCategory.FILM,
            accentHex = 0xFFF59E0B,
            grade = ColorGradeSpec(lutId = "kodak_2383", exposure = 1.02f, contrast = 1.20f, saturation = 1.04f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "fuji_eterna",
            name = "Fuji Eterna Soft",
            category = "Film",
            filterCategory = PresetFilterCategory.FILM,
            accentHex = 0xFF34D399,
            grade = ColorGradeSpec(lutId = "fuji_eterna", exposure = 1.05f, contrast = 0.94f, saturation = 0.90f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "vintage_sepia",
            name = "Warm Sepia 1978",
            category = "Vintage",
            filterCategory = PresetFilterCategory.VINTAGE,
            accentHex = 0xFFD97706,
            grade = ColorGradeSpec(lutId = "vintage_sepia", exposure = 1.01f, contrast = 1.08f, saturation = 0.72f, lutIntensity = 1.0f),
        ),
        LivePresetOption(
            id = "vintage_16mm",
            name = "Faded Matte 16mm",
            category = "Vintage",
            filterCategory = PresetFilterCategory.VINTAGE,
            accentHex = 0xFFA78BFA,
            grade = ColorGradeSpec(lutId = "vintage_16mm", exposure = 1.04f, contrast = 0.90f, saturation = 0.80f, lutIntensity = 1.0f),
        ),
    )

    fun filterByCategory(category: PresetFilterCategory): List<LivePresetOption> {
        if (category == PresetFilterCategory.ALL) return PRESETS
        return PRESETS.filter { it.id == "none" || it.filterCategory == category }
    }

    fun findById(id: String): LivePresetOption =
        PRESETS.firstOrNull { it.id == id } ?: PRESETS.first()
}
