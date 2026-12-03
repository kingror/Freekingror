package com.rorn.editor.domain.model

import java.util.Locale

/**
 * Supported offline app languages for RORN Studio, including RTL metadata for Arabic.
 */
enum class RornLanguage(
    val bcp47Tag: String,
    val badgeCode: String,
    val nativeDisplayName: String,
    val isRtl: Boolean,
) {
    ENGLISH(
        bcp47Tag = "en",
        badgeCode = "EN",
        nativeDisplayName = "English",
        isRtl = false,
    ),
    GERMAN(
        bcp47Tag = "de",
        badgeCode = "DE",
        nativeDisplayName = "Deutsch",
        isRtl = false,
    ),
    RUSSIAN(
        bcp47Tag = "ru",
        badgeCode = "RU",
        nativeDisplayName = "Русский",
        isRtl = false,
    ),
    FRENCH(
        bcp47Tag = "fr",
        badgeCode = "FR",
        nativeDisplayName = "Français",
        isRtl = false,
    ),
    POLISH(
        bcp47Tag = "pl",
        badgeCode = "PL",
        nativeDisplayName = "Polski",
        isRtl = false,
    ),
    ARABIC(
        bcp47Tag = "ar",
        badgeCode = "AR",
        nativeDisplayName = "العربية",
        isRtl = true,
    ),
    ;

    fun toJavaLocale(): Locale = Locale.forLanguageTag(bcp47Tag)

    companion object {
        fun fromStored(raw: String?): RornLanguage {
            if (raw.isNullOrBlank()) return ENGLISH
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) }?.let { return it }
            return fromLanguageTag(raw) ?: ENGLISH
        }

        fun fromLanguageTag(tag: String?): RornLanguage? {
            if (tag.isNullOrBlank()) return null
            val primary = tag.trim()
                .lowercase(Locale.US)
                .substringBefore(',')
                .substringBefore('-')
                .substringBefore('_')
            return entries.firstOrNull { it.bcp47Tag == primary }
        }

        fun resolveSystemDefaultOrEnglish(deviceLocale: Locale = Locale.getDefault()): RornLanguage {
            return fromLanguageTag(deviceLocale.language) ?: ENGLISH
        }
    }
}
