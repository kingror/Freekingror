package com.rorn.editor.presentation.ui

import android.text.format.Formatter
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rorn.editor.BuildConfig
import com.rorn.editor.R
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeCatalog
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.presentation.i18n.subtitleRes
import com.rorn.editor.presentation.i18n.titleRes
import com.rorn.editor.presentation.theme.LocalThemeContext
import com.rorn.editor.presentation.theme.RornThemeColors
import com.rorn.editor.presentation.viewmodel.CacheFeedbackState
import com.rorn.editor.presentation.viewmodel.MainHomeUiState

/**
 * Streamlined, commercial-ready Studio Settings modal for RORN:
 * Keeps essential user controls (App Themes via ThemeContext, App Language & RTL,
 * Daily 3-4 PM Reminder, Update Status, Storage/Cache Cleanup, Commercial License & Version).
 */
@Composable
fun CleanSettingsOverlay(
    uiState: MainHomeUiState,
    onSelectTheme: (RornThemeId) -> Unit,
    onSelectLanguage: (RornLanguage) -> Unit,
    onToggleDailyReminder: (Boolean) -> Unit,
    onCheckForUpdates: () -> Unit,
    onStartUpdate: (mandatory: Boolean) -> Unit,
    onClearCache: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val themeContext = LocalThemeContext.current
    val colors = themeContext.colors

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.pureBlack.copy(alpha = 0.78f))
            .clickable(onClick = onClose)
            .padding(horizontal = 24.dp, vertical = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth(0.76f)
                .fillMaxHeight(0.92f)
                .clip(RoundedCornerShape(14.dp))
                .background(colors.studioVoid)
                .border(1.dp, colors.neonCyan.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
                .clickable(enabled = false) {}
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = stringResource(R.string.settings_title),
                        color = colors.neonCyan,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = stringResource(R.string.settings_subtitle),
                        color = colors.hudTextMuted,
                        fontSize = 11.sp,
                    )
                }

                Text(
                    text = stringResource(R.string.action_done),
                    color = colors.pureBlack,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .clip(RoundedCornerShape(7.dp))
                        .background(colors.neonCyan)
                        .clickable(onClick = onClose)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // 1. App Themes ('Pure Black', 'Midnight Slate', 'High Contrast')
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_theme),
                    colors = colors,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        RornThemeCatalog.ALL.forEach { tokens ->
                            val selected = tokens.id == themeContext.themeId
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
                                    .clickable {
                                        themeContext.setTheme(tokens.id)
                                        onSelectTheme(tokens.id)
                                    }
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = stringResource(tokens.id.titleRes()),
                                    color = if (selected) colors.neonCyan else colors.hudTextPrimary,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    text = stringResource(tokens.id.subtitleRes()),
                                    color = colors.hudTextMuted,
                                    fontSize = 9.sp,
                                )
                            }
                        }
                    }
                }

                // 2. App Language (English, German, Russian, French, Polish, Arabic + RTL)
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_language),
                    colors = colors,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        RornLanguage.entries.chunked(3).forEach { rowLangs ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                rowLangs.forEach { lang ->
                                    val selected = lang == uiState.selectedLanguage
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(
                                                if (selected) colors.neonCyan.copy(alpha = 0.14f)
                                                else colors.pureBlack,
                                            )
                                            .border(
                                                width = if (selected) 1.5.dp else 1.dp,
                                                color = if (selected) colors.neonCyan else colors.dockBorder,
                                                shape = RoundedCornerShape(9.dp),
                                            )
                                            .clickable { onSelectLanguage(lang) }
                                            .padding(horizontal = 10.dp, vertical = 8.dp),
                                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = lang.badgeCode,
                                            color = if (selected) colors.pureBlack else colors.neonBlue,
                                            fontSize = 9.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            fontFamily = FontFamily.Monospace,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(4.dp))
                                                .background(if (selected) colors.neonCyan else colors.studioVoid)
                                                .padding(horizontal = 5.dp, vertical = 2.dp),
                                        )
                                        Text(
                                            text = lang.nativeDisplayName,
                                            color = if (selected) colors.neonCyan else colors.hudTextPrimary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // 3. Daily Push Notification (3:00 PM - 4:00 PM Local)
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_reminder),
                    colors = colors,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Text(
                                text = stringResource(R.string.settings_reminder_title),
                                color = colors.hudTextPrimary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = if (!uiState.notificationsPermissionGranted && uiState.dailyReminderEnabled) {
                                    stringResource(R.string.settings_reminder_perm_disabled)
                                } else {
                                    stringResource(R.string.settings_reminder_desc)
                                },
                                color = colors.hudTextMuted,
                                fontSize = 10.sp,
                            )
                        }
                        Switch(
                            checked = uiState.dailyReminderEnabled,
                            onCheckedChange = onToggleDailyReminder,
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = colors.pureBlack,
                                checkedTrackColor = colors.neonCyan,
                                uncheckedThumbColor = colors.hudTextMuted,
                                uncheckedTrackColor = colors.dockBorder,
                            ),
                        )
                    }
                }

                // 4. App Update Status & 7-Day Grace Window
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_updates),
                    colors = colors,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            val statusText = when (val st = uiState.updateStatus) {
                                is AppUpdateStatus.Checking ->
                                    stringResource(R.string.settings_update_checking)
                                is AppUpdateStatus.UpToDate ->
                                    stringResource(
                                        R.string.settings_update_uptodate,
                                        BuildConfig.VERSION_NAME,
                                        st.installedVersionCode,
                                    )
                                is AppUpdateStatus.UpdateAvailableInGrace ->
                                    if (st.downloadedReadyToInstall) {
                                        stringResource(
                                            R.string.settings_update_downloaded,
                                            st.daysRemaining,
                                            st.hoursRemaining,
                                        )
                                    } else {
                                        stringResource(
                                            R.string.settings_update_grace,
                                            st.availableVersionCode,
                                            st.daysRemaining,
                                            st.hoursRemaining,
                                        )
                                    }
                                is AppUpdateStatus.MandatoryUpdateRequired ->
                                    stringResource(
                                        R.string.settings_update_mandatory,
                                        st.availableVersionCode,
                                    )
                            }
                            Text(
                                text = statusText,
                                color = colors.hudTextPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = stringResource(R.string.settings_update_note),
                                color = colors.hudTextMuted,
                                fontSize = 10.sp,
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (uiState.updateStatus is AppUpdateStatus.UpdateAvailableInGrace ||
                                uiState.updateStatus is AppUpdateStatus.MandatoryUpdateRequired
                            ) {
                                val mandatory = uiState.updateStatus is AppUpdateStatus.MandatoryUpdateRequired
                                val downloaded = (uiState.updateStatus as? AppUpdateStatus.UpdateAvailableInGrace)?.downloadedReadyToInstall == true ||
                                    (uiState.updateStatus as? AppUpdateStatus.MandatoryUpdateRequired)?.downloadedReadyToInstall == true
                                Text(
                                    text = stringResource(
                                        if (downloaded) R.string.settings_update_restart
                                        else R.string.home_update_now,
                                    ),
                                    color = colors.pureBlack,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(7.dp))
                                        .background(colors.neonCyan)
                                        .clickable { onStartUpdate(mandatory) }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                )
                            } else {
                                Text(
                                    text = stringResource(
                                        if (uiState.isCheckingUpdateManually) R.string.settings_checking
                                        else R.string.settings_check_now,
                                    ),
                                    color = colors.neonCyan,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(7.dp))
                                        .border(1.dp, colors.neonCyan, RoundedCornerShape(7.dp))
                                        .clickable(enabled = !uiState.isCheckingUpdateManually, onClick = onCheckForUpdates)
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }

                // 5. Storage & Cache Cleanup
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_storage),
                    colors = colors,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            val sizeLabel = Formatter.formatShortFileSize(
                                context,
                                uiState.temporaryCacheBytes,
                            )
                            Text(
                                text = stringResource(R.string.settings_cache_label, sizeLabel),
                                color = colors.hudTextPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            val cacheFeedbackText = when (val fb = uiState.cacheFeedbackState) {
                                is CacheFeedbackState.Cleared ->
                                    stringResource(R.string.settings_cache_cleared, fb.readableSize)
                                CacheFeedbackState.AlreadyClean ->
                                    stringResource(R.string.settings_cache_clean)
                                null -> null
                            }
                            Text(
                                text = cacheFeedbackText ?: stringResource(R.string.settings_cache_hint),
                                color = if (cacheFeedbackText != null) colors.neonCyan else colors.hudTextMuted,
                                fontSize = 10.sp,
                            )
                        }

                        Text(
                            text = stringResource(R.string.settings_clear_cache),
                            color = colors.hudTextPrimary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier
                                .clip(RoundedCornerShape(7.dp))
                                .border(1.dp, colors.dockBorder, RoundedCornerShape(7.dp))
                                .clickable(onClick = onClearCache)
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }

                // 6. Commercial License & Version Info
                SettingsSectionCard(
                    title = stringResource(R.string.settings_section_license),
                    colors = colors,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = stringResource(
                                R.string.settings_version_line,
                                BuildConfig.VERSION_NAME,
                                BuildConfig.VERSION_CODE,
                            ),
                            color = colors.hudTextPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                        )
                        Text(
                            text = stringResource(R.string.settings_license_body),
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
private fun SettingsSectionCard(
    title: String,
    colors: RornThemeColors,
    content: @Composable () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.pureBlack)
            .border(1.dp, colors.dockBorder, RoundedCornerShape(10.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = title,
            color = colors.neonBlue,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
        )
        content()
    }
}
