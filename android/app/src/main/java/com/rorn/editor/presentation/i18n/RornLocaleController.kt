package com.rorn.editor.presentation.i18n

import android.content.Context
import android.content.res.Configuration
import android.os.LocaleList
import androidx.annotation.StringRes
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.core.os.LocaleListCompat
import com.rorn.editor.R
import com.rorn.editor.domain.model.ExportProfileId
import com.rorn.editor.domain.model.PresetFilterCategory
import com.rorn.editor.domain.model.RornFontFamily
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.domain.model.TextAlignment
import com.rorn.editor.domain.model.TransitionEasing
import com.rorn.editor.domain.model.TransitionPhaseStyle
import com.rorn.editor.domain.model.TransitionType

/**
 * Coordinates per-app locale application (AppCompatDelegate + instant Compose locale overlay),
 * automatic Arabic RTL layout mirroring, and localized string resource lookups for domain enums.
 */
object RornLocaleController {

    fun applyAppLocale(language: RornLanguage) {
        val currentTags = AppCompatDelegate.getApplicationLocales().toLanguageTags()
        val currentResolved = RornLanguage.fromLanguageTag(currentTags)
        if (currentResolved != language) {
            AppCompatDelegate.setApplicationLocales(
                LocaleListCompat.forLanguageTags(language.bcp47Tag),
            )
        }
    }

    fun readAppCompatOrNull(): RornLanguage? {
        val tags = AppCompatDelegate.getApplicationLocales().toLanguageTags()
        if (tags.isBlank()) return null
        return RornLanguage.fromLanguageTag(tags)
    }

    fun createLocalizedContext(base: Context, language: RornLanguage): Context {
        val locale = language.toJavaLocale()
        val config = Configuration(base.resources.configuration).apply {
            setLocale(locale)
            setLocales(LocaleList(locale))
            setLayoutDirection(locale)
        }
        return base.createConfigurationContext(config)
    }
}

/**
 * Applies the selected [RornLanguage] instantaneously across all Compose `stringResource(...)`
 * lookups and sets `LayoutDirection.Rtl` when Arabic (`ar`) is active.
 */
@Composable
fun RornLocalizedStudioProvider(
    language: RornLanguage,
    content: @Composable () -> Unit,
) {
    val baseContext = LocalContext.current
    val localizedContext = remember(baseContext, language) {
        RornLocaleController.createLocalizedContext(baseContext, language)
    }
    val localizedConfig = remember(localizedContext) {
        localizedContext.resources.configuration
    }
    val layoutDirection = if (language.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalContext provides localizedContext,
        LocalConfiguration provides localizedConfig,
        LocalLayoutDirection provides layoutDirection,
    ) {
        content()
    }
}

/**
 * Keeps physical video preview coordinates, touch transform vectors, A/B wipe divider fractions,
 * and chronological timeline/transport direction strictly Left-to-Right even when the surrounding
 * studio UI mirrors into RTL (e.g. Arabic).
 */
@Composable
fun RornLtrVideoStageProvider(
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        content()
    }
}

@StringRes
fun RornThemeId.titleRes(): Int = when (this) {
    RornThemeId.PURE_BLACK_NEON -> R.string.theme_pure_black_name
    RornThemeId.MIDNIGHT_SLATE -> R.string.theme_midnight_slate_name
    RornThemeId.HIGH_CONTRAST -> R.string.theme_high_contrast_name
}

@StringRes
fun RornThemeId.subtitleRes(): Int = when (this) {
    RornThemeId.PURE_BLACK_NEON -> R.string.theme_pure_black_subtitle
    RornThemeId.MIDNIGHT_SLATE -> R.string.theme_midnight_slate_subtitle
    RornThemeId.HIGH_CONTRAST -> R.string.theme_high_contrast_subtitle
}

@StringRes
fun ExportProfileId.titleRes(): Int = when (this) {
    ExportProfileId.FAST_DRAFT -> R.string.export_profile_fast_draft
    ExportProfileId.BALANCED_1080P -> R.string.export_profile_balanced_1080p
    ExportProfileId.HIGH_QUALITY -> R.string.export_profile_high_quality
}

@StringRes
fun ExportProfileId.subtitleRes(): Int = when (this) {
    ExportProfileId.FAST_DRAFT -> R.string.export_profile_fast_draft_sub
    ExportProfileId.BALANCED_1080P -> R.string.export_profile_balanced_1080p_sub
    ExportProfileId.HIGH_QUALITY -> R.string.export_profile_high_quality_sub
}

@StringRes
fun PresetFilterCategory.labelRes(): Int = when (this) {
    PresetFilterCategory.ALL -> R.string.look_category_all
    PresetFilterCategory.CINEMA -> R.string.look_category_cinema
    PresetFilterCategory.FILM -> R.string.look_category_film
    PresetFilterCategory.VINTAGE -> R.string.look_category_vintage
}

@StringRes
fun presetCategoryTagRes(presetId: String): Int = when (presetId) {
    "none" -> R.string.look_tag_natural
    "rec709", "teal_orange", "night_steel", "cyber_neon" -> R.string.look_category_cinema
    "kodak_2383", "fuji_eterna" -> R.string.look_category_film
    else -> R.string.look_category_vintage
}

@StringRes
fun presetDisplayNameRes(presetId: String): Int = when (presetId) {
    "none" -> R.string.look_preset_original
    "rec709" -> R.string.look_preset_rec709
    "teal_orange" -> R.string.look_preset_teal_orange
    "night_steel" -> R.string.look_preset_night_steel
    "cyber_neon" -> R.string.look_preset_cyber_neon
    "kodak_2383" -> R.string.look_preset_kodak_2383
    "fuji_eterna" -> R.string.look_preset_fuji_eterna
    "vintage_sepia" -> R.string.look_preset_warm_sepia
    "vintage_16mm" -> R.string.look_preset_faded_16mm
    else -> R.string.look_preset_original
}

@StringRes
fun TransitionType.labelRes(): Int = when (this) {
    TransitionType.NONE -> R.string.trans_type_cut
    TransitionType.CROSS_DISSOLVE -> R.string.trans_type_dissolve
    TransitionType.DIP_TO_BLACK -> R.string.trans_type_dip_black
    TransitionType.DIP_TO_CYAN -> R.string.trans_type_dip_cyan
    TransitionType.SLIDE_LEFT -> R.string.trans_type_slide_left
    TransitionType.SLIDE_RIGHT -> R.string.trans_type_slide_right
    TransitionType.SLIDE_UP -> R.string.trans_type_slide_up
    TransitionType.SLIDE_DOWN -> R.string.trans_type_slide_down
    TransitionType.PUSH -> R.string.trans_type_push
    TransitionType.WIPE_HORIZONTAL -> R.string.trans_type_wipe_h
    TransitionType.WIPE_VERTICAL -> R.string.trans_type_wipe_v
    TransitionType.WIPE_DIAGONAL -> R.string.trans_type_wipe_diag
    TransitionType.ZOOM_IN -> R.string.trans_type_zoom_in
    TransitionType.ZOOM_OUT -> R.string.trans_type_zoom_out
    TransitionType.SPIN_WHIP -> R.string.trans_type_spin_whip
    TransitionType.GLITCH_FLASH -> R.string.trans_type_glitch_flash
}

@StringRes
fun TransitionPhaseStyle.labelRes(): Int = when (this) {
    TransitionPhaseStyle.MATCH_MAIN -> R.string.trans_phase_match_main
    TransitionPhaseStyle.CROSS_DISSOLVE -> R.string.trans_type_dissolve
    TransitionPhaseStyle.DIP_TO_BLACK -> R.string.trans_type_dip_black
    TransitionPhaseStyle.DIP_TO_CYAN -> R.string.trans_type_dip_cyan
    TransitionPhaseStyle.SLIDE_LEFT -> R.string.trans_type_slide_left
    TransitionPhaseStyle.SLIDE_RIGHT -> R.string.trans_type_slide_right
    TransitionPhaseStyle.SLIDE_UP -> R.string.trans_type_slide_up
    TransitionPhaseStyle.SLIDE_DOWN -> R.string.trans_type_slide_down
    TransitionPhaseStyle.WIPE_HORIZONTAL -> R.string.trans_type_wipe_h
    TransitionPhaseStyle.WIPE_VERTICAL -> R.string.trans_type_wipe_v
    TransitionPhaseStyle.WIPE_DIAGONAL -> R.string.trans_type_wipe_diag
    TransitionPhaseStyle.ZOOM_IN -> R.string.trans_type_zoom_in
    TransitionPhaseStyle.ZOOM_OUT -> R.string.trans_type_zoom_out
    TransitionPhaseStyle.SPIN_WHIP -> R.string.trans_type_spin_whip
    TransitionPhaseStyle.GLITCH_FLASH -> R.string.trans_type_glitch_flash
}

@StringRes
fun TransitionEasing.labelRes(): Int = when (this) {
    TransitionEasing.LINEAR -> R.string.trans_easing_linear
    TransitionEasing.EASE_IN -> R.string.trans_easing_ease_in
    TransitionEasing.EASE_OUT -> R.string.trans_easing_ease_out
    TransitionEasing.EASE_IN_OUT -> R.string.trans_easing_ease_in_out
    TransitionEasing.SNAPPY -> R.string.trans_easing_snappy
}

@StringRes
fun RornFontFamily.labelRes(): Int = when (this) {
    RornFontFamily.CLEAN_SANS -> R.string.font_clean_sans
    RornFontFamily.BOLD_DISPLAY -> R.string.font_bold_display
    RornFontFamily.CONDENSED_CINEMA -> R.string.font_condensed_cinema
    RornFontFamily.MONOSPACE_TECH -> R.string.font_mono_tech
    RornFontFamily.SERIF_EDITORIAL -> R.string.font_serif_editorial
    RornFontFamily.NEON_ITALIC -> R.string.font_neon_italic
}

@StringRes
fun TextAlignment.shortCodeRes(): Int = when (this) {
    TextAlignment.LEFT -> R.string.text_align_short_left
    TextAlignment.CENTER -> R.string.text_align_short_center
    TextAlignment.RIGHT -> R.string.text_align_short_right
}
