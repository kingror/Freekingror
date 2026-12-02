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

    fun evaluateStartupQueue(context: Context): List<RuntimePermissionItem> {
        val required = AndroidPermissionPolicy.requiredStartupPermissions()
        val initialStatuses = HashMap<String, PermissionResolutionStatus>(required.size)
        val pendingQueue = ArrayList<RuntimePermissionItem>(required.size)

        for (item in required) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                item.manifestPermission,
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                initialStatuses[item.manifestPermission] = PermissionResolutionStatus.GRANTED
            } else {
                initialStatuses[item.manifestPermission] = PermissionResolutionStatus.PENDING
                pendingQueue += item
            }
        }

        _readiness.value = PermissionReadinessState(
            items = required,
            statuses = initialStatuses,
            activePermission = pendingQueue.firstOrNull(),
            sequenceCompleted = pendingQueue.isEmpty(),
        )
        return pendingQueue
    }

    fun recordResult(manifestPermission: String, isGranted: Boolean, queue: ArrayDeque<RuntimePermissionItem>) {
        val current = _readiness.value
        val updatedStatuses = current.statuses.toMutableMap().apply {
            this[manifestPermission] = if (isGranted) {
                PermissionResolutionStatus.GRANTED
            } else {
                PermissionResolutionStatus.DENIED
            }
        }
        val nextActive = queue.firstOrNull()
        _readiness.value = current.copy(
            statuses = updatedStatuses,
            activePermission = nextActive,
            sequenceCompleted = nextActive == null,
        )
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
    var queue by remember { mutableStateOf<ArrayDeque<RuntimePermissionItem>?>(null) }
    var currentPromptPermission by remember { mutableStateOf<String?>(null) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { isGranted ->
        val resolvedPerm = currentPromptPermission
        val activeQueue = queue ?: return@rememberLauncherForActivityResult

        if (resolvedPerm != null) {
            coordinator.recordResult(resolvedPerm, isGranted, activeQueue)
            onReadinessChanged(coordinator.readiness.value)
        }

        // Advance automatically to the next ungranted native system popup
        val next = activeQueue.removeFirstOrNull()
        currentPromptPermission = next?.manifestPermission
    }

    LaunchedEffect(Unit) {
        val pending = coordinator.evaluateStartupQueue(context)
        onReadinessChanged(coordinator.readiness.value)
        if (pending.isNotEmpty()) {
            val deque = ArrayDeque(pending)
            val first = deque.removeFirst()
            queue = deque
            currentPromptPermission = first.manifestPermission
        }
    }

    LaunchedEffect(currentPromptPermission) {
        val permissionToAsk = currentPromptPermission ?: return@LaunchedEffect
        launcher.launch(permissionToAsk)
    }
}
