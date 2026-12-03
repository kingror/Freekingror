package com.rorn.editor.presentation

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import com.rorn.editor.data.export.Media3TransformerExporter
import com.rorn.editor.data.local.CrashRecoveryMarkerStore
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.data.local.RornEditorDatabase
import com.rorn.editor.data.media.FreezeFrameCaptureService
import com.rorn.editor.data.media.ProxyTranscodeManager
import com.rorn.editor.data.notification.DailyReminderWorker
import com.rorn.editor.data.repository.RoomClipTransformRepository
import com.rorn.editor.data.update.PlayAppUpdateChecker
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.engine.player.Media3PreviewEngine
import com.rorn.editor.presentation.i18n.RornLocaleController
import com.rorn.editor.presentation.i18n.RornLocalizedStudioProvider
import com.rorn.editor.presentation.permissions.AutoSequentialPermissionLauncher
import com.rorn.editor.presentation.permissions.SequentialPermissionCoordinator
import com.rorn.editor.presentation.theme.RornStudioTheme
import com.rorn.editor.presentation.ui.CleanSettingsOverlay
import com.rorn.editor.presentation.ui.LandscapePreviewEditorScreen
import com.rorn.editor.presentation.ui.MainHomeScreen
import com.rorn.editor.presentation.viewmodel.MainHomeViewModel
import com.rorn.editor.presentation.viewmodel.PreviewEditorViewModel
import java.util.UUID

/**
 * Single-activity commercial host connecting RORN's landscape Main Home Page,
 * Theme Switcher, 6-Language Localization & Arabic RTL support, Studio Settings,
 * 7-Day Play Update Gate, daily notification tap routing, and Landscape Video Editor.
 */
class MainActivity : AppCompatActivity() {

    private var activeHomeViewModel: MainHomeViewModel? = null
    private var notificationTapSignal by mutableStateOf(0)

    private val appUpdateLauncher = registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult(),
    ) { _ ->
        activeHomeViewModel?.onUpdateFlowResultDismissed()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (isFromDailyReminderIntent(intent)) {
            notificationTapSignal++
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val appContext = applicationContext
        val database = RornEditorDatabase.getInstance(appContext)
        val prefsStore = RornCommercialPreferencesStore(appContext)
        val updateChecker = PlayAppUpdateChecker(appContext, prefsStore)
        val recoveryStore = CrashRecoveryMarkerStore(appContext)
        val repository = RoomClipTransformRepository(database, recoveryStore)

        val homeViewModelFactory = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return MainHomeViewModel(
                    context = appContext,
                    database = database,
                    prefsStore = prefsStore,
                    updateChecker = updateChecker,
                ) as T
            }
        }

        val initialReminderLaunch = isFromDailyReminderIntent(intent)

        setContent {
            val permissionCoordinator = remember { SequentialPermissionCoordinator() }
            val homeViewModel: MainHomeViewModel = viewModel(factory = homeViewModelFactory)
            activeHomeViewModel = homeViewModel

            val homeUiState by homeViewModel.uiState.collectAsState()
            var activeProjectId by remember { mutableStateOf<String?>(null) }

            // Hard Update Gate: block navigating to or remaining inside the editor once 7-day grace expires.
            val isUpdateMandatory = homeUiState.updateStatus is AppUpdateStatus.MandatoryUpdateRequired
            LaunchedEffect(isUpdateMandatory) {
                if (isUpdateMandatory) {
                    activeProjectId = null
                    homeViewModel.closeAllHomeModals()
                }
            }

            // Route daily reminder notification taps cleanly back to the studio workspace.
            LaunchedEffect(initialReminderLaunch, notificationTapSignal) {
                if ((initialReminderLaunch && notificationTapSignal == 0) || notificationTapSignal > 0) {
                    homeViewModel.closeAllHomeModals()
                }
            }

            // Sync AppCompat per-app locale cleanly without disrupting editor state
            LaunchedEffect(homeUiState.selectedLanguage) {
                RornLocaleController.applyAppLocale(homeUiState.selectedLanguage)
            }

            DisposableEffect(this, homeViewModel) {
                val observer = LifecycleEventObserver { _, event ->
                    if (event == Lifecycle.Event.ON_RESUME) {
                        homeViewModel.onAppResumed()
                    }
                }
                lifecycle.addObserver(observer)
                onDispose {
                    lifecycle.removeObserver(observer)
                }
            }

            AutoSequentialPermissionLauncher(
                coordinator = permissionCoordinator,
                onReadinessChanged = {
                    homeViewModel.refreshNotificationPermissionState()
                },
            )

            RornLocalizedStudioProvider(language = homeUiState.selectedLanguage) {
                RornStudioTheme(
                    themeId = homeUiState.selectedThemeId,
                    onSelectTheme = homeViewModel::selectTheme,
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        val currentProjectId = activeProjectId
                        if (currentProjectId == null || isUpdateMandatory) {
                            MainHomeScreen(
                                uiState = homeUiState,
                                onCreateNewProject = {
                                    if (homeViewModel.canNavigateToEditor()) {
                                        activeProjectId = UUID.randomUUID().toString()
                                    }
                                },
                                onOpenProject = { projectId ->
                                    if (homeViewModel.canNavigateToEditor()) {
                                        activeProjectId = projectId
                                    }
                                },
                                onDeleteProject = homeViewModel::deleteRecentProject,
                                onOpenThemePicker = homeViewModel::openThemePicker,
                                onSelectTheme = homeViewModel::selectTheme,
                                onCloseThemePicker = homeViewModel::closeThemePicker,
                                onOpenLanguagePicker = homeViewModel::openLanguagePicker,
                                onSelectLanguage = homeViewModel::selectLanguage,
                                onCloseLanguagePicker = homeViewModel::closeLanguagePicker,
                                onOpenSettings = homeViewModel::openSettings,
                                onDismissGraceBanner = homeViewModel::dismissUpdateBannerForSession,
                                onStartUpdate = { mandatory ->
                                    homeViewModel.startAppUpdate(mandatory, appUpdateLauncher)
                                },
                            )
                        } else {
                            val editorViewModel = remember(currentProjectId) {
                                PreviewEditorViewModel(
                                    projectId = currentProjectId,
                                    repository = repository,
                                    previewEngine = Media3PreviewEngine(appContext),
                                    exporter = Media3TransformerExporter(appContext),
                                    freezeCaptureService = FreezeFrameCaptureService(appContext),
                                    proxyManager = ProxyTranscodeManager(appContext),
                                    appContext = appContext,
                                )
                            }

                            DisposableEffect(currentProjectId) {
                                onDispose {
                                    editorViewModel.onLifecycleBackgrounded()
                                    editorViewModel.releaseResources()
                                }
                            }

                            LandscapePreviewEditorScreen(
                                viewModel = editorViewModel,
                                permissionCoordinator = permissionCoordinator,
                                runStartupPermissions = false,
                                onBackToHome = {
                                    editorViewModel.onLifecycleBackgrounded()
                                    activeProjectId = null
                                },
                                onOpenSettings = homeViewModel::openSettings,
                            )
                        }

                        if (homeUiState.settingsVisible && !isUpdateMandatory) {
                            CleanSettingsOverlay(
                                uiState = homeUiState,
                                onSelectTheme = homeViewModel::selectTheme,
                                onSelectLanguage = homeViewModel::selectLanguage,
                                onToggleDailyReminder = homeViewModel::setDailyReminderEnabled,
                                onCheckForUpdates = homeViewModel::checkForUpdatesNow,
                                onStartUpdate = { mandatory ->
                                    homeViewModel.startAppUpdate(mandatory, appUpdateLauncher)
                                },
                                onClearCache = homeViewModel::clearTemporaryCache,
                                onClose = homeViewModel::closeSettings,
                            )
                        }
                    }
                }
            }
        }
    }

    private fun isFromDailyReminderIntent(intent: Intent?): Boolean {
        return intent?.getStringExtra(DailyReminderWorker.EXTRA_LAUNCH_SOURCE) ==
            DailyReminderWorker.SOURCE_DAILY_REMINDER
    }
}
