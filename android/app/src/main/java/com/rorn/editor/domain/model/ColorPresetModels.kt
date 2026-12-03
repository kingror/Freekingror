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

/**
 * Pure deterministic 1D LUT curve shared between the live OpenGL ES preview ([ShaderProgramCache])
 * and offline Media3 Transformer export ([RornColorGradeGlEffect]) so exported colors match preview 1:1.
 */
object StudioLutCurve {
    fun computeRgb(lutId: String, tInput: Float): Triple<Float, Float, Float> {
        val t = tInput.coerceIn(0f, 1f)
        return when (lutId) {
            "rec709" -> {
                val s = t * t * (3f - 2f * t)
                val v = lerp(t, s, 0.22f)
                Triple(v, v, v)
            }
            "teal_orange" -> Triple(
                (t + 0.08f * t - 0.04f * (1f - t)).coerceIn(0f, 1f),
                (t + 0.02f * (1f - t)).coerceIn(0f, 1f),
                (t + 0.11f * (1f - t) - 0.08f * t).coerceIn(0f, 1f),
            )
            "kodak_2383" -> {
                val s = t * t * (3f - 2f * t)
                val base = lerp(t, s, 0.35f)
                Triple(
                    (base * 1.04f + 0.015f).coerceIn(0f, 1f),
                    (base * 0.99f).coerceIn(0f, 1f),
                    (base * 0.93f + 0.02f * (1f - base)).coerceIn(0f, 1f),
                )
            }
            "fuji_eterna" -> {
                val lifted = (0.045f + t * 0.92f).coerceIn(0f, 1f)
                Triple(
                    (lifted * 0.98f).coerceIn(0f, 1f),
                    (lifted * 1.02f).coerceIn(0f, 1f),
                    (lifted * 1.01f).coerceIn(0f, 1f),
                )
            }
            "night_steel" -> {
                val gamma = Math.pow(t.toDouble(), 1.12).toFloat()
                Triple(
                    (gamma * 0.88f).coerceIn(0f, 1f),
                    (gamma * 0.96f).coerceIn(0f, 1f),
                    (gamma * 1.12f + 0.03f * (1f - gamma)).coerceIn(0f, 1f),
                )
            }
            "cyber_neon" -> Triple(
                (t * 0.92f + 0.08f * t * t).coerceIn(0f, 1f),
                (t * 1.06f + 0.04f * (1f - t)).coerceIn(0f, 1f),
                (t * 1.14f + 0.05f * (1f - t)).coerceIn(0f, 1f),
            )
            "vintage_sepia" -> {
                val warm = (0.03f + t * 0.94f).coerceIn(0f, 1f)
                Triple(
                    (warm * 1.08f + 0.03f).coerceIn(0f, 1f),
                    (warm * 0.97f + 0.01f).coerceIn(0f, 1f),
                    (warm * 0.80f).coerceIn(0f, 1f),
                )
            }
            "vintage_16mm" -> {
                val matte = (0.07f + t * 0.86f).coerceIn(0f, 1f)
                Triple(
                    (matte * 1.02f).coerceIn(0f, 1f),
                    (matte * 0.99f + 0.01f * (1f - t)).coerceIn(0f, 1f),
                    (matte * 1.04f + 0.02f * (1f - t)).coerceIn(0f, 1f),
                )
            }
            else -> Triple(t, t, t)
        }
    }

    val ALL_LUT_IDS = listOf(
        "none",
        "rec709",
        "teal_orange",
        "kodak_2383",
        "fuji_eterna",
        "night_steel",
        "cyber_neon",
        "vintage_sepia",
        "vintage_16mm",
    )

    private fun lerp(a: Float, b: Float, t: Float): Float = a + (b - a) * t
}
