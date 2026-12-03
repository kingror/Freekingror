package com.rorn.editor.data.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import com.rorn.editor.BuildConfig
import com.rorn.editor.data.local.RornCommercialPreferencesStore
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.usecase.AppUpdateGracePolicy
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

data class PlayUpdateCheckOutcome(
    val status: AppUpdateStatus,
    val playUpdateInfo: AppUpdateInfo?,
)

/**
 * Non-blocking Google Play Core In-App Update checker integrated with [AppUpdateGracePolicy].
 * - Safely degrades offline or when Play Services is unavailable without blocking startup.
 * - Prevents concurrent/looping update prompts via [isChecking] and [isPromptInFlight].
 * - Supports Flexible In-App Updates during the 7-day grace window (including restart-to-complete
 *   when [InstallStatus.DOWNLOADED]) and Immediate Update / Store gate once 7 days expire.
 */
class PlayAppUpdateChecker(
    context: Context,
    private val prefsStore: RornCommercialPreferencesStore,
) {
    private val appContext = context.applicationContext
    private val appUpdateManager: AppUpdateManager by lazy {
        AppUpdateManagerFactory.create(appContext)
    }

    private val isChecking = AtomicBoolean(false)
    private val isPromptInFlight = AtomicBoolean(false)
    private var installListener: InstallStateUpdatedListener? = null

    fun evaluateCachedWithoutNetwork(nowMs: Long = System.currentTimeMillis()): AppUpdateStatus {
        val persisted = prefsStore.readUpdateTracking()
        val eval = AppUpdateGracePolicy.evaluate(
            installedVersionCode = BuildConfig.VERSION_CODE,
            availableVersionCode = null,
            persistedTracking = persisted,
            nowMs = nowMs,
        )
        prefsStore.saveUpdateTracking(eval.nextTrackingState)
        return eval.status
    }

    suspend fun checkForUpdateNonBlocking(
        nowMs: Long = System.currentTimeMillis(),
        timeoutMs: Long = 4_500L,
    ): PlayUpdateCheckOutcome = withContext(Dispatchers.IO) {
        val installedCode = BuildConfig.VERSION_CODE
        val persisted = prefsStore.readUpdateTracking()

        if (!isChecking.compareAndSet(false, true)) {
            val cached = AppUpdateGracePolicy.evaluate(
                installedVersionCode = installedCode,
                availableVersionCode = null,
                persistedTracking = persisted,
                nowMs = nowMs,
            )
            return@withContext PlayUpdateCheckOutcome(cached.status, null)
        }

        try {
            val playInfo: AppUpdateInfo? = withTimeoutOrNull(timeoutMs) {
                fetchPlayUpdateInfoOrNull()
            }

            val downloadedReady = playInfo?.installStatus() == InstallStatus.DOWNLOADED ||
                persisted.isFlexibleUpdateDownloaded

            val availableCode: Int? = playInfo?.let { info ->
                when (info.updateAvailability()) {
                    UpdateAvailability.UPDATE_AVAILABLE,
                    UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> info.availableVersionCode()
                    UpdateAvailability.UPDATE_NOT_AVAILABLE -> installedCode
                    else -> null
                }
            }

            val eval = AppUpdateGracePolicy.evaluate(
                installedVersionCode = installedCode,
                availableVersionCode = availableCode,
                persistedTracking = persisted,
                nowMs = nowMs,
                downloadedReadyToInstall = downloadedReady,
            )
            prefsStore.saveUpdateTracking(eval.nextTrackingState)

            PlayUpdateCheckOutcome(
                status = eval.status,
                playUpdateInfo = playInfo,
            )
        } finally {
            isChecking.set(false)
        }
    }

    fun registerInstallListener(onFlexibleDownloaded: () -> Unit) {
        unregisterInstallListener()
        val listener = InstallStateUpdatedListener { state ->
            if (state.installStatus() == InstallStatus.DOWNLOADED) {
                val updated = prefsStore.readUpdateTracking().copy(isFlexibleUpdateDownloaded = true)
                prefsStore.saveUpdateTracking(updated)
                onFlexibleDownloaded()
            }
        }
        installListener = listener
        runCatching { appUpdateManager.registerListener(listener) }
    }

    fun unregisterInstallListener() {
        val current = installListener ?: return
        installListener = null
        runCatching { appUpdateManager.unregisterListener(current) }
    }

    fun notifyUpdateFlowResultDismissed() {
        isPromptInFlight.set(false)
    }

    fun completeFlexibleUpdateIfReady(): Boolean {
        return runCatching {
            appUpdateManager.completeUpdate()
            true
        }.getOrDefault(false)
    }

    fun startUpdateFlow(
        playUpdateInfo: AppUpdateInfo?,
        mandatory: Boolean,
        launcher: ActivityResultLauncher<IntentSenderRequest>,
    ): Boolean {
        if (!isPromptInFlight.compareAndSet(false, true)) {
            return false
        }

        if (playUpdateInfo?.installStatus() == InstallStatus.DOWNLOADED) {
            isPromptInFlight.set(false)
            return completeFlexibleUpdateIfReady()
        }

        if (playUpdateInfo != null) {
            val preferredType = if (mandatory) AppUpdateType.IMMEDIATE else AppUpdateType.FLEXIBLE
            val allowedType = when {
                playUpdateInfo.isUpdateTypeAllowed(preferredType) -> preferredType
                playUpdateInfo.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE) -> AppUpdateType.IMMEDIATE
                playUpdateInfo.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) -> AppUpdateType.FLEXIBLE
                else -> null
            }
            if (allowedType != null) {
                val options = AppUpdateOptions.newBuilder(allowedType).build()
                val started = runCatching {
                    appUpdateManager.startUpdateFlowForResult(
                        playUpdateInfo,
                        launcher,
                        options,
                    )
                }.getOrDefault(false)
                if (started) return true
            }
        }

        isPromptInFlight.set(false)
        openPlayStorePage()
        return false
    }

    fun openPlayStorePage() {
        val packageId = appContext.packageName.removeSuffix(".debug")
        val marketIntent = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("market://details?id=$packageId"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val startedMarket = runCatching {
            appContext.startActivity(marketIntent)
            true
        }.getOrDefault(false)

        if (!startedMarket) {
            val webIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=$packageId"),
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { appContext.startActivity(webIntent) }
        }
    }

    private suspend fun fetchPlayUpdateInfoOrNull(): AppUpdateInfo? =
        suspendCancellableCoroutine { cont ->
            runCatching {
                appUpdateManager.appUpdateInfo
                    .addOnSuccessListener { info ->
                        if (cont.isActive) cont.resume(info)
                    }
                    .addOnFailureListener {
                        if (cont.isActive) cont.resume(null)
                    }
                    .addOnCanceledListener {
                        if (cont.isActive) cont.resume(null)
                    }
            }.onFailure {
                if (cont.isActive) cont.resume(null)
            }
        }
}
