package com.rorn.editor.domain.usecase

import com.rorn.editor.domain.model.AutoSaveStatus
import com.rorn.editor.domain.model.AutoSaveTimingConfig
import com.rorn.editor.domain.model.AutoSaveUiState
import com.rorn.editor.domain.model.EditUrgency
import com.rorn.editor.domain.repository.ClipTransformRepository
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Clean Architecture Domain UseCase orchestrating change-driven auto-save for RORN.
 *
 * Core guarantees:
 * 1. **Zero Idle Saves**: No periodic timers; Room writes are scheduled ONLY when
 *    [notifyProjectChanged] detects a fingerprint change relative to the last saved state.
 * 2. **Revert Detection**: If consecutive edits revert the project back to the exact
 *    saved fingerprint, pending debounce timers are cancelled and dirty state resets without I/O.
 * 3. **Smart Debounce + Max-Wait Cap**: Rapid drags/pinches coalesce cleanly behind a
 *    configurable debounce (default 1000ms), while a max-wait cap (default 5000ms) guarantees
 *    long continuous edit bursts still checkpoint safely.
 * 4. **Lifecycle-Safe Background Flush**: Uses a dedicated [persistenceScope] backed by
 *    [ioDispatcher] so `ON_STOP` / ViewModel teardown flushes pending edits off the main thread.
 */
class ChangeDrivenAutoSaveUseCase(
    private val projectId: String,
    private val repository: ClipTransformRepository,
    private val uiScope: CoroutineScope,
    private val config: AutoSaveTimingConfig = AutoSaveTimingConfig(),
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    private val persistenceScope: CoroutineScope = CoroutineScope(SupervisorJob() + ioDispatcher),
    private val clockMs: () -> Long = System::currentTimeMillis,
    private val commitSnapshot: suspend (committedRevision: Long) -> Unit,
) {

    private val _state = MutableStateFlow(AutoSaveUiState())
    val state: StateFlow<AutoSaveUiState> = _state.asStateFlow()

    private val commitMutex = Mutex()
    private val stateLock = Any()

    private var savedFingerprint: Long? = null
    private var currentFingerprint: Long? = null
    private var dirtyRevision: Long = 0L
    private var savedRevision: Long = 0L
    private var firstDirtyAtMs: Long? = null

    private var debounceJob: Job? = null
    private var badgeResetJob: Job? = null
    private var activeUrgency: EditUrgency? = null

    /**
     * Seeds the initial saved baseline right after loading from Room DB so opening
     * a project never triggers a redundant initial save.
     */
    fun seedInitialBaselineIfUnset(baselineFingerprint: Long, lastSavedAtMs: Long? = null) {
        synchronized(stateLock) {
            if (savedFingerprint == null && dirtyRevision == 0L) {
                savedFingerprint = baselineFingerprint
                currentFingerprint = baselineFingerprint
                if (lastSavedAtMs != null && lastSavedAtMs > 0L) {
                    _state.value = _state.value.copy(lastSavedAtMs = lastSavedAtMs)
                }
            }
        }
    }

    /**
     * Notifies the auto-save engine of a meaningful project mutation.
     * Returns immediately without blocking the UI or OpenGL render thread.
     */
    fun notifyProjectChanged(
        newFingerprint: Long,
        urgency: EditUrgency = EditUrgency.NORMAL,
        reason: String = "edit",
    ) {
        val scheduleDelayMs: Long?
        val targetRevision: Long

        synchronized(stateLock) {
            // If baseline wasn't seeded yet, treat first observed state as baseline or seed prior
            if (savedFingerprint == null) {
                savedFingerprint = newFingerprint
                currentFingerprint = newFingerprint
                return
            }

            // If user reverted cleanly back to exact last-saved state, skip Room write!
            if (newFingerprint == savedFingerprint) {
                debounceJob?.cancel()
                debounceJob = null
                activeUrgency = null
                firstDirtyAtMs = null
                currentFingerprint = newFingerprint
                savedRevision = dirtyRevision
                repository.clearUnsavedRecoveryMarker(projectId, savedRevision)
                _state.value = _state.value.copy(
                    status = AutoSaveStatus.IDLE,
                    hasUnsavedChanges = false,
                    pendingDebounceMs = null,
                )
                return
            }

            // Skip redundant timer churn if fingerprint didn't actually change
            if (newFingerprint == currentFingerprint && _state.value.hasUnsavedChanges) {
                return
            }

            currentFingerprint = newFingerprint
            dirtyRevision += 1L
            targetRevision = dirtyRevision
            val nowMs = clockMs()
            val firstDirty = firstDirtyAtMs ?: nowMs.also { firstDirtyAtMs = it }

            repository.markUnsavedRecoveryMarker(
                projectId = projectId,
                revision = targetRevision,
                reason = reason,
            )

            // Preserve higher-priority MAJOR urgency if already queued
            val effectiveUrgency = if (debounceJob?.isActive == true && activeUrgency == EditUrgency.MAJOR) {
                EditUrgency.MAJOR
            } else {
                urgency
            }
            activeUrgency = effectiveUrgency

            val requestedDebounce = config.debounceFor(effectiveUrgency)
            val elapsedInBurst = (nowMs - firstDirty).coerceAtLeast(0L)
            val remainingCap = (config.maxWaitCapMs - elapsedInBurst).coerceAtLeast(0L)
            scheduleDelayMs = minOf(requestedDebounce, remainingCap)

            badgeResetJob?.cancel()
            if (_state.value.status != AutoSaveStatus.SAVING) {
                _state.value = _state.value.copy(
                    status = AutoSaveStatus.DIRTY_PENDING,
                    hasUnsavedChanges = true,
                    pendingDebounceMs = scheduleDelayMs,
                )
            } else {
                _state.value = _state.value.copy(
                    hasUnsavedChanges = true,
                    pendingDebounceMs = scheduleDelayMs,
                )
            }
        }

        scheduleDebouncedCommit(scheduleDelayMs)
    }

    private fun scheduleDebouncedCommit(delayMs: Long?) {
        val effectiveDelay = delayMs ?: return
        debounceJob?.cancel()
        debounceJob = uiScope.launch {
            if (effectiveDelay > 0L) {
                delay(effectiveDelay)
            }
            flushIfDirtyInternal()
        }
    }

    /**
     * Flushes any unsaved changes immediately onto [persistenceScope] / [ioDispatcher].
     * Safe to invoke from `Lifecycle.Event.ON_STOP` or `ViewModel.onCleared()`.
     */
    fun flushOnLifecycleExit(releaseScopeAfterFlush: Boolean = false) {
        val shouldFlush = synchronized(stateLock) {
            debounceJob?.cancel()
            debounceJob = null
            activeUrgency = null
            hasUnsavedChangesLocked()
        }
        if (!shouldFlush) {
            if (releaseScopeAfterFlush) {
                persistenceScope.cancel()
            }
            return
        }

        persistenceScope.launch {
            try {
                flushIfDirtyInternal()
            } finally {
                if (releaseScopeAfterFlush) {
                    persistenceScope.cancel()
                }
            }
        }
    }

    /**
     * Suspends until any pending dirty state is committed on [ioDispatcher].
     */
    suspend fun flushNow() {
        synchronized(stateLock) {
            debounceJob?.cancel()
            debounceJob = null
            activeUrgency = null
        }
        flushIfDirtyInternal()
    }

    private suspend fun flushIfDirtyInternal() {
        commitMutex.withLock {
            val snapshotToCommit = synchronized(stateLock) {
                if (!hasUnsavedChangesLocked()) {
                    _state.value = _state.value.copy(
                        status = AutoSaveStatus.IDLE,
                        hasUnsavedChanges = false,
                        pendingDebounceMs = null,
                    )
                    return
                }
                val rev = dirtyRevision
                val fp = currentFingerprint
                _state.value = _state.value.copy(
                    status = AutoSaveStatus.SAVING,
                    hasUnsavedChanges = true,
                    pendingDebounceMs = null,
                )
                rev to fp
            }

            val (targetRevision, committedFingerprint) = snapshotToCommit
            val result = runCatching {
                withContext(ioDispatcher) {
                    commitSnapshot(targetRevision)
                }
            }

            var followUpDelayMs: Long? = null
            synchronized(stateLock) {
                result.onSuccess {
                    savedRevision = maxOf(savedRevision, targetRevision)
                    savedFingerprint = committedFingerprint
                    repository.clearUnsavedRecoveryMarker(projectId, targetRevision)

                    val moreEditsArrivedDuringSave = currentFingerprint != committedFingerprint
                    if (!moreEditsArrivedDuringSave) {
                        firstDirtyAtMs = null
                        activeUrgency = null
                        val savedAt = clockMs()
                        _state.value = AutoSaveUiState(
                            status = AutoSaveStatus.SAVED,
                            hasUnsavedChanges = false,
                            lastSavedAtMs = savedAt,
                            pendingDebounceMs = null,
                        )
                        scheduleBadgeResetToIdle()
                    } else {
                        // Coalesce edits that happened mid-save using standard debounce
                        firstDirtyAtMs = clockMs()
                        val delayMs = config.debounceFor(activeUrgency ?: EditUrgency.NORMAL)
                        followUpDelayMs = delayMs
                        _state.value = _state.value.copy(
                            status = AutoSaveStatus.DIRTY_PENDING,
                            hasUnsavedChanges = true,
                            pendingDebounceMs = delayMs,
                        )
                    }
                }.onFailure {
                    _state.value = _state.value.copy(
                        status = AutoSaveStatus.ERROR,
                        hasUnsavedChanges = true,
                        pendingDebounceMs = null,
                    )
                }
            }

            if (followUpDelayMs != null) {
                scheduleDebouncedCommit(followUpDelayMs)
            }
        }
    }

    private fun scheduleBadgeResetToIdle() {
        badgeResetJob?.cancel()
        badgeResetJob = uiScope.launch {
            delay(config.savedBadgeHoldMs)
            synchronized(stateLock) {
                if (_state.value.status == AutoSaveStatus.SAVED && !hasUnsavedChangesLocked()) {
                    _state.value = _state.value.copy(status = AutoSaveStatus.IDLE)
                }
            }
        }
    }

    fun hasUnsavedChanges(): Boolean = synchronized(stateLock) {
        hasUnsavedChangesLocked()
    }

    private fun hasUnsavedChangesLocked(): Boolean {
        val savedFp = savedFingerprint ?: return false
        val currentFp = currentFingerprint ?: return false
        return currentFp != savedFp && dirtyRevision > savedRevision
    }

    fun release() {
        debounceJob?.cancel()
        badgeResetJob?.cancel()
        flushOnLifecycleExit(releaseScopeAfterFlush = true)
    }
}
