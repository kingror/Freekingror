package com.rorn.editor.presentation.viewmodel

import android.content.Context
import android.text.format.Formatter
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.data.local.RornEditorDatabase
import com.rorn.editor.data.local.StudioPreferencesEntity
import com.rorn.editor.data.notification.DailyReminderScheduler
import com.rorn.editor.data.notification.DailyReminderWorker
import com.rorn.editor.data.update.PlayAppUpdateChecker
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.presentation.i18n.RornLocaleController
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

sealed interface CacheFeedbackState {
    data class Cleared(val readableSize: String) : CacheFeedbackState
    data object AlreadyClean : CacheFeedbackState
}

data class MainHomeUiState(
    val selectedThemeId: RornThemeId = RornThemeId.PURE_BLACK_NEON,
    val selectedLanguage: RornLanguage = RornLanguage.ENGLISH,
    val dailyReminderEnabled: Boolean = true,
    val notificationsPermissionGranted: Boolean = true,
    val updateStatus: AppUpdateStatus = AppUpdateStatus.Checking(0),
    val updateBannerDismissedForSession: Boolean = false,
    val isCheckingUpdateManually: Boolean = false,
    val recentProjects: List<ProjectEditorMetadata> = emptyList(),
    val settingsVisible: Boolean = false,
    val themePickerVisible: Boolean = false,
    val languagePickerVisible: Boolean = false,
    val temporaryCacheBytes: Long = 0L,
    val cacheFeedbackState: CacheFeedbackState? = null,
)

/**
 * MVVM ViewModel for RORN Studio's clean Main Home Page, Studio Settings modal,
 * live Theme selector (synced with Room DB + SharedPreferences), Multi-Language switcher,
 * Daily 3-4 PM notification toggle, and 7-day Play Update gate.
 */
class MainHomeViewModel(
    context: Context,
    private val database: RornEditorDatabase,
    private val prefsStore: RornCommercialPreferencesStore,
    private val updateChecker: PlayAppUpdateChecker,
) : ViewModel() {

    private val appContext = context.applicationContext

    private val updateStatusFlow = MutableStateFlow(
        updateChecker.evaluateCachedWithoutNetwork(),
    )
    private val bannerDismissedFlow = MutableStateFlow(false)
    private val checkingManualFlow = MutableStateFlow(false)
    private val settingsVisibleFlow = MutableStateFlow(false)
    private val themePickerVisibleFlow = MutableStateFlow(false)
    private val languagePickerVisibleFlow = MutableStateFlow(false)
    private val notificationsPermittedFlow = MutableStateFlow(
        DailyReminderWorker.hasNotificationPermission(appContext),
    )
    private val tempCacheBytesFlow = MutableStateFlow(0L)
    private val cacheFeedbackFlow = MutableStateFlow<CacheFeedbackState?>(null)

    @Volatile
    private var latestPlayUpdateInfo: AppUpdateInfo? = null

    private val recentProjectsFlow: StateFlow<List<ProjectEditorMetadata>> =
        database.projectMetaDao()
            .observeAllProjects()
            .map { list -> list.map { it.toDomain() } }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(5_000L),
                initialValue = emptyList(),
            )

    private val updateMetaBundle = combine(
        updateStatusFlow,
        bannerDismissedFlow,
        checkingManualFlow,
        notificationsPermittedFlow,
    ) { status, dismissed, checking, permGranted ->
        UpdateBundle(status, dismissed, checking, permGranted)
    }

    private val settingsBundle = combine(
        settingsVisibleFlow,
        themePickerVisibleFlow,
        languagePickerVisibleFlow,
        tempCacheBytesFlow,
        cacheFeedbackFlow,
    ) { visible, themePicker, languagePicker, cacheBytes, feedback ->
        ModalBundle(visible, themePicker, languagePicker, cacheBytes, feedback)
    }

    private val studioPreferencesBundle = combine(
        prefsStore.selectedThemeId,
        prefsStore.selectedLanguage,
        prefsStore.dailyReminderEnabled,
    ) { themeId, language, reminderEnabled ->
        Triple(themeId, language, reminderEnabled)
    }

    val uiState: StateFlow<MainHomeUiState> = combine(
        studioPreferencesBundle,
        recentProjectsFlow,
        updateMetaBundle,
        settingsBundle,
    ) { prefsTriple, projects, upd, cfg ->
        MainHomeUiState(
            selectedThemeId = prefsTriple.first,
            selectedLanguage = prefsTriple.second,
            dailyReminderEnabled = prefsTriple.third,
            notificationsPermissionGranted = upd.permGranted,
            updateStatus = upd.status,
            updateBannerDismissedForSession = upd.dismissed,
            isCheckingUpdateManually = upd.checking,
            recentProjects = projects,
            settingsVisible = cfg.settingsVisible,
            themePickerVisible = cfg.themePickerVisible,
            languagePickerVisible = cfg.languagePickerVisible,
            temporaryCacheBytes = cfg.cacheBytes,
            cacheFeedbackState = cfg.cacheFeedback,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000L),
        initialValue = MainHomeUiState(
            selectedThemeId = prefsStore.selectedThemeId.value,
            selectedLanguage = prefsStore.selectedLanguage.value,
            dailyReminderEnabled = prefsStore.dailyReminderEnabled.value,
            updateStatus = updateStatusFlow.value,
        ),
    )

    init {
        hydrateStudioPreferences()
        updateChecker.registerInstallListener {
            updateStatusFlow.value = updateChecker.evaluateCachedWithoutNetwork()
        }
        // Non-blocking startup update check: never delays UI launch
        runBackgroundUpdateCheck(userInitiated = false)
    }

    private fun hydrateStudioPreferences() {
        viewModelScope.launch(Dispatchers.IO) {
            val roomPrefs = database.studioPreferencesDao().getPreferencesOnce()
            val appCompatLang = RornLocaleController.readAppCompatOrNull()
            if (roomPrefs != null) {
                val resolvedTheme = RornThemeId.fromStored(roomPrefs.selectedThemeId)
                val resolvedLang = appCompatLang ?: RornLanguage.fromStored(roomPrefs.selectedLanguageTag)
                prefsStore.setThemeId(resolvedTheme)
                prefsStore.setLanguage(resolvedLang)
            } else {
                if (appCompatLang != null && !prefsStore.hasExplicitStoredLanguage()) {
                    prefsStore.setLanguage(appCompatLang)
                }
                persistPreferencesToRoom()
            }
        }
    }

    private fun persistPreferencesToRoom() {
        val theme = prefsStore.selectedThemeId.value
        val language = prefsStore.selectedLanguage.value
        val reminder = prefsStore.dailyReminderEnabled.value
        viewModelScope.launch(Dispatchers.IO) {
            database.studioPreferencesDao().upsert(
                StudioPreferencesEntity(
                    selectedThemeId = theme.name,
                    selectedLanguageTag = language.bcp47Tag,
                    dailyReminderEnabled = reminder,
                    updatedAtMs = System.currentTimeMillis(),
                ),
            )
        }
    }

    fun canNavigateToEditor(): Boolean {
        val current = updateChecker.evaluateCachedWithoutNetwork()
        updateStatusFlow.value = current
        return current !is AppUpdateStatus.MandatoryUpdateRequired
    }

    fun onAppResumed() {
        refreshNotificationPermissionState()
        updateStatusFlow.value = updateChecker.evaluateCachedWithoutNetwork()
        runBackgroundUpdateCheck(userInitiated = false)
    }

    fun onUpdateFlowResultDismissed() {
        updateChecker.notifyUpdateFlowResultDismissed()
        updateStatusFlow.value = updateChecker.evaluateCachedWithoutNetwork()
    }

    fun selectTheme(themeId: RornThemeId) {
        prefsStore.setThemeId(themeId)
        persistPreferencesToRoom()
    }

    fun selectLanguage(language: RornLanguage) {
        prefsStore.setLanguage(language)
        persistPreferencesToRoom()
        languagePickerVisibleFlow.value = false
        RornLocaleController.applyAppLocale(language)
        viewModelScope.launch(Dispatchers.IO) {
            DailyReminderWorker.ensureNotificationChannel(appContext)
        }
    }

    fun openThemePicker() {
        languagePickerVisibleFlow.value = false
        themePickerVisibleFlow.value = true
    }

    fun closeThemePicker() {
        themePickerVisibleFlow.value = false
    }

    fun openLanguagePicker() {
        themePickerVisibleFlow.value = false
        languagePickerVisibleFlow.value = true
    }

    fun closeLanguagePicker() {
        languagePickerVisibleFlow.value = false
    }

    fun setDailyReminderEnabled(enabled: Boolean) {
        prefsStore.setDailyReminderEnabled(enabled)
        persistPreferencesToRoom()
        refreshNotificationPermissionState()
        DailyReminderScheduler.syncFromPreferences(
            context = appContext,
            replaceExisting = true,
        )
    }

    fun refreshNotificationPermissionState() {
        notificationsPermittedFlow.value = DailyReminderWorker.hasNotificationPermission(appContext)
    }

    fun openSettings() {
        cacheFeedbackFlow.value = null
        themePickerVisibleFlow.value = false
        languagePickerVisibleFlow.value = false
        refreshNotificationPermissionState()
        settingsVisibleFlow.value = true
        viewModelScope.launch {
            tempCacheBytesFlow.value = prefsStore.computeTemporaryCacheBytes()
        }
    }

    fun closeSettings() {
        settingsVisibleFlow.value = false
    }

    fun closeAllHomeModals() {
        settingsVisibleFlow.value = false
        themePickerVisibleFlow.value = false
        languagePickerVisibleFlow.value = false
    }

    fun clearTemporaryCache() {
        viewModelScope.launch {
            val freed = prefsStore.clearTemporaryCaches()
            tempCacheBytesFlow.value = prefsStore.computeTemporaryCacheBytes()
            val readable = Formatter.formatShortFileSize(appContext, freed)
            cacheFeedbackFlow.value = if (freed > 0L) {
                CacheFeedbackState.Cleared(readable)
            } else {
                CacheFeedbackState.AlreadyClean
            }
        }
    }

    fun checkForUpdatesNow() {
        bannerDismissedFlow.value = false
        runBackgroundUpdateCheck(userInitiated = true)
    }

    fun dismissUpdateBannerForSession() {
        bannerDismissedFlow.value = true
    }

    fun startAppUpdate(
        mandatory: Boolean,
        launcher: ActivityResultLauncher<IntentSenderRequest>,
    ) {
        updateChecker.startUpdateFlow(
            playUpdateInfo = latestPlayUpdateInfo,
            mandatory = mandatory,
            launcher = launcher,
        )
    }

    override fun onCleared() {
        updateChecker.unregisterInstallListener()
        super.onCleared()
    }

    fun deleteRecentProject(projectId: String) {
        viewModelScope.launch(Dispatchers.IO) {
            database.clipDao().deleteAllForProject(projectId)
            database.markerDao().deleteAllForProject(projectId)
            database.snapshotDao().deleteAllForProject(projectId)
            database.projectMetaDao().deleteByProject(projectId)
        }
    }

    private fun runBackgroundUpdateCheck(userInitiated: Boolean) {
        viewModelScope.launch {
            if (userInitiated) {
                checkingManualFlow.value = true
            }
            val outcome = updateChecker.checkForUpdateNonBlocking()
            latestPlayUpdateInfo = outcome.playUpdateInfo
            updateStatusFlow.value = outcome.status
            if (userInitiated) {
                checkingManualFlow.value = false
            }
        }
    }

    private data class UpdateBundle(
        val status: AppUpdateStatus,
        val dismissed: Boolean,
        val checking: Boolean,
        val permGranted: Boolean,
    )

    private data class ModalBundle(
        val settingsVisible: Boolean,
        val themePickerVisible: Boolean,
        val languagePickerVisible: Boolean,
        val cacheBytes: Long,
        val cacheFeedback: CacheFeedbackState?,
    )
}
