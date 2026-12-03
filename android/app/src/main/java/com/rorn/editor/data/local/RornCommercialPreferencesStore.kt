package com.rorn.editor.data.local

import android.content.Context
import android.content.SharedPreferences
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.domain.model.UpdateGraceTrackingState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.random.Random

/**
 * Thread-safe persistent store for RORN commercial release settings:
 * - Selected UI theme ('Pure Black' default, 'Midnight Slate', 'High Contrast')
 * - Daily 3:00-4:00 PM reminder toggle & strict 24-hour / epoch-day deduplication metadata
 * - 7-day Play update grace tracking timestamps + monotonic wall-clock floor
 * - Proxy / freeze-frame temporary cache cleanup
 */
class RornCommercialPreferencesStore(context: Context) {
    private val appContext = context.applicationContext
    private val prefs: SharedPreferences = appContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE,
    )

    private val _selectedThemeId = MutableStateFlow(readThemeId())
    val selectedThemeId: StateFlow<RornThemeId> = _selectedThemeId.asStateFlow()

    private val _selectedLanguage = MutableStateFlow(readLanguage())
    val selectedLanguage: StateFlow<RornLanguage> = _selectedLanguage.asStateFlow()

    private val _dailyReminderEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_DAILY_REMINDER_ENABLED, true),
    )
    val dailyReminderEnabled: StateFlow<Boolean> = _dailyReminderEnabled.asStateFlow()

    private val _updateTracking = MutableStateFlow(readUpdateTracking())
    val updateTracking: StateFlow<UpdateGraceTrackingState> = _updateTracking.asStateFlow()

    private fun readThemeId(): RornThemeId {
        return RornThemeId.fromStored(prefs.getString(KEY_SELECTED_THEME, RornThemeId.PURE_BLACK_NEON.name))
    }

    private fun readLanguage(): RornLanguage {
        val raw = prefs.getString(KEY_SELECTED_LANGUAGE, null)
        return if (raw != null) {
            RornLanguage.fromStored(raw)
        } else {
            RornLanguage.resolveSystemDefaultOrEnglish()
        }
    }

    fun setThemeId(themeId: RornThemeId) {
        prefs.edit().putString(KEY_SELECTED_THEME, themeId.name).apply()
        _selectedThemeId.value = themeId
    }

    fun setLanguage(language: RornLanguage) {
        prefs.edit().putString(KEY_SELECTED_LANGUAGE, language.bcp47Tag).apply()
        _selectedLanguage.value = language
    }

    fun hasExplicitStoredLanguage(): Boolean = prefs.contains(KEY_SELECTED_LANGUAGE)

    fun isDailyReminderEnabled(): Boolean {
        return prefs.getBoolean(KEY_DAILY_REMINDER_ENABLED, true)
    }

    fun setDailyReminderEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DAILY_REMINDER_ENABLED, enabled).apply()
        _dailyReminderEnabled.value = enabled
    }

    fun readUpdateTracking(): UpdateGraceTrackingState {
        val trackedVersion = if (prefs.contains(KEY_UPDATE_TRACKED_VERSION)) {
            prefs.getInt(KEY_UPDATE_TRACKED_VERSION, -1).takeIf { it > 0 }
        } else {
            null
        }
        val firstSeenMs = if (prefs.contains(KEY_UPDATE_FIRST_SEEN_MS)) {
            prefs.getLong(KEY_UPDATE_FIRST_SEEN_MS, -1L).takeIf { it > 0L }
        } else {
            null
        }
        val maxWallMs = if (prefs.contains(KEY_UPDATE_MAX_CLOCK_MS)) {
            prefs.getLong(KEY_UPDATE_MAX_CLOCK_MS, -1L).takeIf { it > 0L }
        } else {
            null
        }
        val lastCheckedMs = if (prefs.contains(KEY_UPDATE_LAST_CHECKED_MS)) {
            prefs.getLong(KEY_UPDATE_LAST_CHECKED_MS, -1L).takeIf { it > 0L }
        } else {
            null
        }
        val downloaded = prefs.getBoolean(KEY_UPDATE_DOWNLOADED_READY, false)
        return UpdateGraceTrackingState(
            trackedAvailableVersionCode = trackedVersion,
            firstSeenAvailableAtMs = firstSeenMs,
            maxObservedWallClockMs = maxWallMs,
            lastCheckedAtMs = lastCheckedMs,
            isFlexibleUpdateDownloaded = downloaded,
            bannerDismissedForSession = _updateTracking.valueOrDefault(),
        )
    }

    private fun MutableStateFlow<UpdateGraceTrackingState>?.valueOrDefault(): Boolean {
        return this?.value?.bannerDismissedForSession ?: false
    }

    fun saveUpdateTracking(state: UpdateGraceTrackingState) {
        prefs.edit().apply {
            if (state.trackedAvailableVersionCode != null && state.firstSeenAvailableAtMs != null) {
                putInt(KEY_UPDATE_TRACKED_VERSION, state.trackedAvailableVersionCode)
                putLong(KEY_UPDATE_FIRST_SEEN_MS, state.firstSeenAvailableAtMs)
                putBoolean(KEY_UPDATE_DOWNLOADED_READY, state.isFlexibleUpdateDownloaded)
            } else {
                remove(KEY_UPDATE_TRACKED_VERSION)
                remove(KEY_UPDATE_FIRST_SEEN_MS)
                remove(KEY_UPDATE_DOWNLOADED_READY)
            }
            if (state.maxObservedWallClockMs != null) {
                putLong(KEY_UPDATE_MAX_CLOCK_MS, state.maxObservedWallClockMs)
            }
            if (state.lastCheckedAtMs != null) {
                putLong(KEY_UPDATE_LAST_CHECKED_MS, state.lastCheckedAtMs)
            }
        }.apply()
        _updateTracking.value = state
    }

    fun getLastNotifiedEpochDay(): Long? {
        return if (prefs.contains(KEY_LAST_NOTIFIED_EPOCH_DAY)) {
            prefs.getLong(KEY_LAST_NOTIFIED_EPOCH_DAY, Long.MIN_VALUE)
                .takeIf { it != Long.MIN_VALUE }
        } else {
            null
        }
    }

    fun getLastNotifiedAtMs(): Long? {
        return if (prefs.contains(KEY_LAST_NOTIFIED_AT_MS)) {
            prefs.getLong(KEY_LAST_NOTIFIED_AT_MS, -1L).takeIf { it > 0L }
        } else {
            null
        }
    }

    fun recordDailyNotificationSent(epochDay: Long, sentAtMs: Long) {
        prefs.edit()
            .putLong(KEY_LAST_NOTIFIED_EPOCH_DAY, epochDay)
            .putLong(KEY_LAST_NOTIFIED_AT_MS, sentAtMs)
            .apply()
    }

    fun getOrCreateScheduleMinuteOffset(): Int {
        val stored = prefs.getInt(KEY_REMINDER_JITTER_MIN, -1)
        if (stored in 2..42) return stored
        val generated = Random(System.nanoTime()).nextInt(2, 43)
        prefs.edit().putInt(KEY_REMINDER_JITTER_MIN, generated).apply()
        return generated
    }

    suspend fun computeTemporaryCacheBytes(): Long = withContext(Dispatchers.IO) {
        var total = 0L
        val dirs = listOfNotNull(
            appContext.cacheDir,
            appContext.externalCacheDir,
            File(appContext.filesDir, "proxies"),
        )
        for (dir in dirs) {
            total += dirSizeRecursive(dir)
        }
        total
    }

    suspend fun clearTemporaryCaches(): Long = withContext(Dispatchers.IO) {
        val before = computeTemporaryCacheBytes()
        deleteContentsSafely(appContext.cacheDir)
        appContext.externalCacheDir?.let { deleteContentsSafely(it) }
        deleteContentsSafely(File(appContext.filesDir, "proxies"))
        val after = computeTemporaryCacheBytes()
        (before - after).coerceAtLeast(0L)
    }

    private fun dirSizeRecursive(root: File): Long {
        if (!root.exists()) return 0L
        if (root.isFile) return root.length()
        val children = root.listFiles() ?: return 0L
        var sum = 0L
        for (child in children) {
            sum += dirSizeRecursive(child)
        }
        return sum
    }

    private fun deleteContentsSafely(dir: File) {
        if (!dir.exists() || !dir.isDirectory) return
        val children = dir.listFiles() ?: return
        for (child in children) {
            if (child.isDirectory) {
                deleteContentsSafely(child)
            }
            runCatching { child.delete() }
        }
    }

    companion object {
        private const val PREFS_NAME = "rorn_commercial_prefs"
        private const val KEY_SELECTED_THEME = "selected_theme_id"
        private const val KEY_SELECTED_LANGUAGE = "selected_language_tag"
        private const val KEY_DAILY_REMINDER_ENABLED = "daily_reminder_enabled"
        private const val KEY_UPDATE_TRACKED_VERSION = "update_tracked_version_code"
        private const val KEY_UPDATE_FIRST_SEEN_MS = "update_first_seen_at_ms"
        private const val KEY_UPDATE_MAX_CLOCK_MS = "update_max_wall_clock_ms"
        private const val KEY_UPDATE_LAST_CHECKED_MS = "update_last_checked_at_ms"
        private const val KEY_UPDATE_DOWNLOADED_READY = "update_downloaded_ready"
        private const val KEY_LAST_NOTIFIED_EPOCH_DAY = "daily_last_notified_epoch_day"
        private const val KEY_LAST_NOTIFIED_AT_MS = "daily_last_notified_at_ms"
        private const val KEY_REMINDER_JITTER_MIN = "daily_reminder_minute_offset"
    }
}
