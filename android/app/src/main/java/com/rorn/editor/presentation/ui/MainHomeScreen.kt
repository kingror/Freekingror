package com.rorn.editor.presentation.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.BuildConfig
import com.rorn.editor.R
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeCatalog
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.presentation.i18n.presetDisplayNameRes
import com.rorn.editor.presentation.i18n.subtitleRes
import com.rorn.editor.presentation.i18n.titleRes
import com.rorn.editor.presentation.theme.LocalThemeContext
import com.rorn.editor.presentation.theme.RornThemeColors
import com.rorn.editor.presentation.viewmodel.MainHomeUiState
import java.text.DateFormat
import java.util.Date

/**
 * Clean, horizontal/landscape Main Page for RORN Studio:
 * - Zero cluttered ads, watermarks, or placeholder tabs.
 * - Visible top-bar Theme Switcher button, Language Switcher button (6 languages + Arabic RTL),
 *   and clean Studio Settings trigger.
 * - Direct "+ NEW PROJECT" workflow and Room-persisted recent projects list.
 * - Non-blocking 7-day grace period update banner & mandatory Update Gate once 7 days expire.
 */
@Composable
fun MainHomeScreen(
    uiState: MainHomeUiState,
    onCreateNewProject: () -> Unit,
    onOpenProject: (String) -> Unit,
    onDeleteProject: (String) -> Unit,
    onOpenThemePicker: () -> Unit,
    onSelectTheme: (RornThemeId) -> Unit,
    onCloseThemePicker: () -> Unit,
    onOpenLanguagePicker: () -> Unit,
    onSelectLanguage: (RornLanguage) -> Unit,
    onCloseLanguagePicker: () -> Unit,
    onOpenSettings: () -> Unit,
    onDismissGraceBanner: () -> Unit,
    onStartUpdate: (mandatory: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val themeContext = LocalThemeContext.current
    val colors = themeContext.colors
    val activeThemeTitle = stringResource(uiState.selectedThemeId.titleRes())

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.pureBlack),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Top Studio Header (Brand + Theme Button + Language Button + Settings Action)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier.weight(1f, fill = false),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.studioVoid)
                            .border(1.5.dp, colors.neonCyan, RoundedCornerShape(8.dp))
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.studio_brand),
                            color = colors.neonCyan,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace,
                            letterSpacing = 3.sp,
                        )
                    }
                    Column(modifier = Modifier.weight(1f, fill = false)) {
                        Text(
                            text = stringResource(R.string.home_tagline),
                            color = colors.hudTextPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = stringResource(R.string.home_subtitle_format, activeThemeTitle),
                            color = colors.hudTextMuted,
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    // App Theme Button (synced with Settings + persisted in Room & SharedPreferences)
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.studioVoid)
                            .border(1.dp, colors.neonBlue.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                            .clickable(onClick = onOpenThemePicker)
                            .padding(horizontal = 11.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(colors.neonCyan)
                                .border(1.dp, colors.neonBlue, CircleShape),
                        )
                        Text(
                            text = "${stringResource(R.string.home_theme_button_prefix)}: $activeThemeTitle",
                            color = colors.hudTextPrimary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1,
                        )
                    }

                    // Multi-Language Switcher Button (EN / DE / RU / FR / PL / AR)
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.studioVoid)
                            .border(1.dp, colors.neonBlue.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                            .clickable(onClick = onOpenLanguagePicker)
                            .padding(horizontal = 11.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = uiState.selectedLanguage.badgeCode,
                            color = colors.pureBlack,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .background(colors.neonBlue)
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        )
                        Text(
                            text = uiState.selectedLanguage.nativeDisplayName,
                            color = colors.hudTextPrimary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                        )
                    }

                    // Studio Settings Button
                    Text(
                        text = stringResource(R.string.home_settings_button),
                        color = colors.neonCyan,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.studioVoid)
                            .border(1.dp, colors.neonCyan.copy(alpha = 0.6f), RoundedCornerShape(8.dp))
                            .clickable(onClick = onOpenSettings)
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }

            // Non-blocking Update Notice during the 7-Day Grace Period
            val graceStatus = uiState.updateStatus as? AppUpdateStatus.UpdateAvailableInGrace
            if (graceStatus != null && !uiState.updateBannerDismissedForSession) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.studioVoid)
                        .border(1.dp, colors.neonBlue.copy(alpha = 0.7f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(
                            R.string.home_update_banner,
                            graceStatus.daysRemaining,
                            graceStatus.hoursRemaining,
                        ),
                        color = colors.hudTextPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.weight(1f),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = stringResource(R.string.home_later),
                            color = colors.hudTextMuted,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, colors.dockBorder, RoundedCornerShape(6.dp))
                                .clickable(onClick = onDismissGraceBanner)
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        )
                        Text(
                            text = stringResource(R.string.home_update_now),
                            color = colors.pureBlack,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(colors.neonCyan)
                                .clickable { onStartUpdate(false) }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        )
                    }
                }
            }

            // Main Horizontal Split Studio Workspace
            Row(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // Left Action Panel
                Column(
                    modifier = Modifier
                        .weight(0.42f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.studioVoid)
                        .border(1.dp, colors.dockBorder, RoundedCornerShape(14.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = stringResource(R.string.home_precision_timeline),
                            color = colors.neonBlue,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                        )
                        Text(
                            text = stringResource(R.string.home_hero_title),
                            color = colors.hudTextPrimary,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(R.string.home_hero_description),
                            color = colors.hudTextMuted,
                            fontSize = 12.sp,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(colors.neonCyan)
                                .clickable(onClick = onCreateNewProject)
                                .padding(vertical = 13.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = stringResource(R.string.home_new_project),
                                color = colors.pureBlack,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                            )
                        }

                        Text(
                            text = stringResource(R.string.home_version_footer, BuildConfig.VERSION_NAME),
                            color = colors.hudTextMuted,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                }

                // Right Recent Projects Panel
                Column(
                    modifier = Modifier
                        .weight(0.58f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.studioVoid)
                        .border(1.dp, colors.dockBorder, RoundedCornerShape(14.dp))
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = stringResource(
                                R.string.home_recent_projects_count,
                                uiState.recentProjects.size,
                            ),
                            color = colors.neonCyan,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                        )
                        Text(
                            text = stringResource(R.string.home_local_room_db),
                            color = colors.hudTextMuted,
                            fontSize = 9.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                    }

                    if (uiState.recentProjects.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(colors.pureBlack)
                                .border(1.dp, colors.dockBorder, RoundedCornerShape(10.dp))
                                .padding(horizontal = 16.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = stringResource(R.string.home_no_projects),
                                color = colors.hudTextMuted,
                                fontSize = 12.sp,
                            )
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(vertical = 2.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(uiState.recentProjects, key = { it.projectId }) { meta ->
                                RecentProjectCard(
                                    meta = meta,
                                    language = uiState.selectedLanguage,
                                    colors = colors,
                                    onOpen = { onOpenProject(meta.projectId) },
                                    onDelete = { onDeleteProject(meta.projectId) },
                                )
                            }
                        }
                    }
                }
            }
        }

        // Theme Selector Dialog on Home Screen (live preview + synced with Settings)
        if (uiState.themePickerVisible) {
            HomeThemePickerModal(
                selectedThemeId = uiState.selectedThemeId,
                colors = colors,
                onSelectTheme = { themeId ->
                    themeContext.setTheme(themeId)
                    onSelectTheme(themeId)
                },
                onClose = onCloseThemePicker,
            )
        }

        // 6-Language Selector Dialog on Home Screen (instant switch + Arabic RTL)
        if (uiState.languagePickerVisible) {
            HomeLanguagePickerModal(
                selectedLanguage = uiState.selectedLanguage,
                colors = colors,
                onSelectLanguage = onSelectLanguage,
                onClose = onCloseLanguagePicker,
            )
        }

        // Mandatory Blocking Update Gate ONLY once 7-day grace window has fully expired
        val mandatory = uiState.updateStatus as? AppUpdateStatus.MandatoryUpdateRequired
        if (mandatory != null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(colors.pureBlack.copy(alpha = 0.96f))
                    .clickable(enabled = false) {}
                    .padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth(0.56f)
                        .clip(RoundedCornerShape(16.dp))
                        .background(colors.studioVoid)
                        .border(1.5.dp, colors.neonCyan, RoundedCornerShape(16.dp))
                        .padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = stringResource(R.string.home_update_required_title),
                        color = colors.neonCyan,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = stringResource(
                            R.string.home_update_required_body,
                            mandatory.availableVersionCode,
                        ),
                        color = colors.hudTextPrimary,
                        fontSize = 12.sp,
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.neonCyan)
                            .clickable { onStartUpdate(true) }
                            .padding(vertical = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = stringResource(R.string.home_update_play),
                            color = colors.pureBlack,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeThemePickerModal(
    selectedThemeId: RornThemeId,
    colors: RornThemeColors,
    onSelectTheme: (RornThemeId) -> Unit,
    onClose: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.pureBlack.copy(alpha = 0.78f))
            .clickable(onClick = onClose)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth(0.70f)
                .clip(RoundedCornerShape(14.dp))
                .background(colors.studioVoid)
                .border(1.5.dp, colors.neonCyan.copy(alpha = 0.75f), RoundedCornerShape(14.dp))
                .clickable(enabled = false) {}
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = stringResource(R.string.picker_theme_title),
                        color = colors.neonCyan,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = stringResource(R.string.picker_theme_subtitle),
                        color = colors.hudTextMuted,
                        fontSize = 11.sp,
                    )
                }
                Text(
                    text = stringResource(R.string.action_done),
                    color = colors.pureBlack,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(7.dp))
                        .background(colors.neonCyan)
                        .clickable(onClick = onClose)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                RornThemeCatalog.ALL.forEach { tokens ->
                    val selected = tokens.id == selectedThemeId
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (selected) colors.neonCyan.copy(alpha = 0.14f)
                                else colors.pureBlack,
                            )
                            .border(
                                width = if (selected) 1.5.dp else 1.dp,
                                color = if (selected) colors.neonCyan else colors.dockBorder,
                                shape = RoundedCornerShape(10.dp),
                            )
                            .clickable { onSelectTheme(tokens.id) }
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(14.dp)
                                    .clip(CircleShape)
                                    .background(Color(tokens.pureBlackHex))
                                    .border(1.5.dp, Color(tokens.neonCyanHex), CircleShape),
                            )
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .clip(CircleShape)
                                    .background(Color(tokens.neonBlueHex)),
                            )
                        }
                        Text(
                            text = stringResource(tokens.id.titleRes()),
                            color = if (selected) colors.neonCyan else colors.hudTextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(tokens.id.subtitleRes()),
                            color = colors.hudTextMuted,
                            fontSize = 10.sp,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeLanguagePickerModal(
    selectedLanguage: RornLanguage,
    colors: RornThemeColors,
    onSelectLanguage: (RornLanguage) -> Unit,
    onClose: () -> Unit,
) {
    val rows = RornLanguage.entries.chunked(3)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.pureBlack.copy(alpha = 0.78f))
            .clickable(onClick = onClose)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth(0.72f)
                .clip(RoundedCornerShape(14.dp))
                .background(colors.studioVoid)
                .border(1.5.dp, colors.neonCyan.copy(alpha = 0.75f), RoundedCornerShape(14.dp))
                .clickable(enabled = false) {}
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = stringResource(R.string.picker_language_title),
                        color = colors.neonCyan,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = stringResource(R.string.picker_language_subtitle),
                        color = colors.hudTextMuted,
                        fontSize = 11.sp,
                    )
                }
                Text(
                    text = stringResource(R.string.action_close),
                    color = colors.pureBlack,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(7.dp))
                        .background(colors.neonCyan)
                        .clickable(onClick = onClose)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                rows.forEach { rowLanguages ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        rowLanguages.forEach { language ->
                            val selected = language == selectedLanguage
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        if (selected) colors.neonCyan.copy(alpha = 0.14f)
                                        else colors.pureBlack,
                                    )
                                    .border(
                                        width = if (selected) 1.5.dp else 1.dp,
                                        color = if (selected) colors.neonCyan else colors.dockBorder,
                                        shape = RoundedCornerShape(10.dp),
                                    )
                                    .clickable { onSelectLanguage(language) }
                                    .padding(11.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = language.badgeCode,
                                        color = if (selected) colors.pureBlack else colors.neonCyan,
                                        fontSize = 9.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontFamily = FontFamily.Monospace,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(4.dp))
                                            .background(if (selected) colors.neonCyan else colors.studioVoid)
                                            .padding(horizontal = 6.dp, vertical = 2.dp),
                                    )
                                    Text(
                                        text = stringResource(
                                            if (language.isRtl) R.string.picker_rtl_badge
                                            else R.string.picker_ltr_badge,
                                        ),
                                        color = if (language.isRtl) colors.neonBlue else colors.hudTextMuted,
                                        fontSize = 9.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                Text(
                                    text = language.nativeDisplayName,
                                    color = if (selected) colors.neonCyan else colors.hudTextPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RecentProjectCard(
    meta: ProjectEditorMetadata,
    language: RornLanguage,
    colors: RornThemeColors,
    onOpen: () -> Unit,
    onDelete: () -> Unit,
) {
    val savedLabel = if (meta.lastSavedAtMs > 0L) {
        DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, language.toJavaLocale())
            .format(Date(meta.lastSavedAtMs))
    } else {
        stringResource(R.string.home_just_created)
    }
    val presetName = stringResource(presetDisplayNameRes(meta.selectedPresetId))

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.pureBlack)
            .border(1.dp, colors.dockBorder, RoundedCornerShape(10.dp))
            .clickable(onClick = onOpen)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 10.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = stringResource(R.string.home_project_title, meta.projectId.take(14)),
                color = colors.hudTextPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = stringResource(R.string.home_project_meta, savedLabel, presetName),
                color = colors.hudTextMuted,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                text = stringResource(R.string.home_open),
                color = colors.pureBlack,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(colors.neonCyan)
                    .clickable(onClick = onOpen)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
            )
            Text(
                text = stringResource(R.string.home_delete),
                color = colors.hudTextMuted,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .border(1.dp, colors.dockBorder, RoundedCornerShape(6.dp))
                    .clickable(onClick = onDelete)
                    .padding(horizontal = 8.dp, vertical = 5.dp),
            )
        }
    }
}
