package com.rorn.editor.data.local

import android.content.Context
import android.content.SharedPreferences

/**
 * Ultra-lightweight crash/recovery checkpoint store paired with Room DB commits.
 *
 * - Marks an uncommitted dirty checkpoint asynchronously via [SharedPreferences.Editor.apply]
 *   whenever an unsaved edit occurs.
 * - Clears the dirty flag only after Room DB finishes committing the snapshot.
 * - Allows instant crash/unclean-exit detection on next editor launch without reading large blobs.
 */
class CrashRecoveryMarkerStore(context: Context) {

    private val prefs: SharedPreferences = context.applicationContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE,
    )

    fun markDirty(projectId: String, revision: Long, reason: String) {
        prefs.edit()
            .putBoolean(keyDirty(projectId), true)
            .putLong(keyDirtyRev(projectId), revision)
            .putString(keyDirtyReason(projectId), reason)
            .putLong(keyDirtyTs(projectId), System.currentTimeMillis())
            .apply()
    }

    fun markClean(projectId: String, committedRevision: Long) {
        val currentDirtyRev = prefs.getLong(keyDirtyRev(projectId), 0L)
        val editor = prefs.edit()
            .putLong(keyCleanRev(projectId), committedRevision)
            .putLong(keyCleanTs(projectId), System.currentTimeMillis())

        // Only clear the dirty crash flag if no newer edit raced past committedRevision
        if (committedRevision >= currentDirtyRev) {
            editor.putBoolean(keyDirty(projectId), false)
        }
        editor.apply()
    }

    fun hasPendingCrashRecovery(projectId: String): Boolean {
        val isDirty = prefs.getBoolean(keyDirty(projectId), false)
        val dirtyRev = prefs.getLong(keyDirtyRev(projectId), 0L)
        val cleanRev = prefs.getLong(keyCleanRev(projectId), 0L)
        return isDirty && dirtyRev > cleanRev
    }

    private fun keyDirty(projectId: String) = "${projectId}_dirty"
    private fun keyDirtyRev(projectId: String) = "${projectId}_dirty_rev"
    private fun keyDirtyReason(projectId: String) = "${projectId}_dirty_reason"
    private fun keyDirtyTs(projectId: String) = "${projectId}_dirty_ts"
    private fun keyCleanRev(projectId: String) = "${projectId}_clean_rev"
    private fun keyCleanTs(projectId: String) = "${projectId}_clean_ts"

    private companion object {
        const val PREFS_NAME = "rorn_crash_recovery_markers"
    }
}
