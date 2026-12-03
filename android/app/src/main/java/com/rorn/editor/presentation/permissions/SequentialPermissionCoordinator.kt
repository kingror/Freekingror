package com.rorn.editor.presentation.permissions

import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.rorn.editor.domain.model.AndroidPermissionPolicy
import com.rorn.editor.domain.model.PermissionReadinessState
import com.rorn.editor.domain.model.PermissionResolutionStatus
import com.rorn.editor.domain.model.RuntimePermissionItem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Pure ViewModel-compatible state holder tracking sequential startup permission readiness
 * without forcing navigation to any dedicated permission screen.
 */
class SequentialPermissionCoordinator {
    private val _readiness = MutableStateFlow(PermissionReadinessState())
    val readiness: StateFlow<PermissionReadinessState> = _readiness.asStateFlow()

    private var sequenceStarted = false
    private val pendingQueue = ArrayDeque<RuntimePermissionItem>()

    fun beginStartupSequenceIfNeeded(context: Context): String? {
        if (sequenceStarted) {
            return _readiness.value.activePermission?.manifestPermission
        }
        sequenceStarted = true
        val pending = evaluateStartupQueue(context)
        pendingQueue.clear()
        pendingQueue.addAll(pending)
        val first = pendingQueue.removeFirstOrNull()
        _readiness.value = _readiness.value.copy(
            activePermission = first,
            sequenceCompleted = first == null,
        )
        return first?.manifestPermission
    }

    fun evaluateStartupQueue(context: Context): List<RuntimePermissionItem> {
        val required = AndroidPermissionPolicy.requiredStartupPermissions()
        val initialStatuses = HashMap<String, PermissionResolutionStatus>(required.size)
        val pendingList = ArrayList<RuntimePermissionItem>(required.size)

        val hasPartialVisualAccess = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
            ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
            ) == PackageManager.PERMISSION_GRANTED

        for (item in required) {
            val isVisualMediaPerm = item.manifestPermission == android.Manifest.permission.READ_MEDIA_VIDEO ||
                item.manifestPermission == android.Manifest.permission.READ_MEDIA_IMAGES
            val granted = ContextCompat.checkSelfPermission(
                context,
                item.manifestPermission,
            ) == PackageManager.PERMISSION_GRANTED || (hasPartialVisualAccess && isVisualMediaPerm)

            if (granted) {
                initialStatuses[item.manifestPermission] = PermissionResolutionStatus.GRANTED
            } else {
                initialStatuses[item.manifestPermission] = PermissionResolutionStatus.PENDING
                pendingList += item
            }
        }

        _readiness.value = PermissionReadinessState(
            items = required,
            statuses = initialStatuses,
            activePermission = pendingList.firstOrNull(),
            sequenceCompleted = pendingList.isEmpty(),
        )
        return pendingList
    }

    fun onPermissionDialogResult(manifestPermission: String, isGranted: Boolean): String? {
        val current = _readiness.value
        val updatedStatuses = current.statuses.toMutableMap().apply {
            this[manifestPermission] = if (isGranted) {
                PermissionResolutionStatus.GRANTED
            } else {
                PermissionResolutionStatus.DENIED
            }
        }
        val nextActive = pendingQueue.removeFirstOrNull()
        _readiness.value = current.copy(
            statuses = updatedStatuses,
            activePermission = nextActive,
            sequenceCompleted = nextActive == null,
        )
        return nextActive?.manifestPermission
    }
}

/**
 * Headless Composable attached directly to the root editor/home scaffold (NO separate screen).
 *
 * Automatically checks required runtime permissions on launch and invokes native Android
 * system permission dialogs sequentially one-by-one using [ActivityResultContracts.RequestPermission].
 */
@Composable
fun AutoSequentialPermissionLauncher(
    coordinator: SequentialPermissionCoordinator,
    onReadinessChanged: (PermissionReadinessState) -> Unit = {},
) {
    val context = LocalContext.current
    var currentPromptPermission by remember { mutableStateOf<String?>(null) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { isGranted ->
        val resolvedPerm = currentPromptPermission ?: return@rememberLauncherForActivityResult
        val nextPerm = coordinator.onPermissionDialogResult(resolvedPerm, isGranted)
        onReadinessChanged(coordinator.readiness.value)
        currentPromptPermission = nextPerm
    }

    LaunchedEffect(coordinator) {
        val firstPerm = coordinator.beginStartupSequenceIfNeeded(context)
        onReadinessChanged(coordinator.readiness.value)
        if (firstPerm != null) {
            currentPromptPermission = firstPerm
        }
    }

    LaunchedEffect(currentPromptPermission) {
        val permissionToAsk = currentPromptPermission ?: return@LaunchedEffect
        launcher.launch(permissionToAsk)
    }
}
