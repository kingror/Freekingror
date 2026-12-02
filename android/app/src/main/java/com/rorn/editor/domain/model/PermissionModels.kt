package com.rorn.editor.domain.model

import android.Manifest
import android.os.Build

/**
 * Clean Architecture domain spec for runtime Android permissions requested automatically
 * one-by-one on app launch via Activity Result APIs (with zero dedicated permission screen).
 */
data class RuntimePermissionItem(
    val manifestPermission: String,
    val label: String,
    val requiredForExport: Boolean,
    val requiredForImport: Boolean,
)

enum class PermissionResolutionStatus {
    PENDING,
    GRANTED,
    DENIED,
}

data class PermissionReadinessState(
    val items: List<RuntimePermissionItem> = emptyList(),
    val statuses: Map<String, PermissionResolutionStatus> = emptyMap(),
    val activePermission: RuntimePermissionItem? = null,
    val sequenceCompleted: Boolean = false,
) {
    val canImportLocalMedia: Boolean
        get() = items.filter { it.requiredForImport }
            .all { statuses[it.manifestPermission] == PermissionResolutionStatus.GRANTED }

    val canExportToDeviceGallery: Boolean
        get() = items.filter { it.requiredForExport }
            .all { statuses[it.manifestPermission] == PermissionResolutionStatus.GRANTED }
}

object AndroidPermissionPolicy {
    fun requiredStartupPermissions(sdkInt: Int = Build.VERSION.SDK_INT): List<RuntimePermissionItem> {
        val list = mutableListOf<RuntimePermissionItem>()
        when {
            sdkInt >= Build.VERSION_CODES.TIRAMISU -> {
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.READ_MEDIA_VIDEO,
                    label = "Video Library",
                    requiredForExport = false,
                    requiredForImport = true,
                )
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.READ_MEDIA_IMAGES,
                    label = "Photos & Overlays",
                    requiredForExport = false,
                    requiredForImport = true,
                )
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.READ_MEDIA_AUDIO,
                    label = "Music & Soundtracks",
                    requiredForExport = false,
                    requiredForImport = true,
                )
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.POST_NOTIFICATIONS,
                    label = "Export Render Alerts",
                    requiredForExport = false,
                    requiredForImport = false,
                )
            }
            sdkInt >= Build.VERSION_CODES.Q -> {
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.READ_EXTERNAL_STORAGE,
                    label = "Media Storage",
                    requiredForExport = false,
                    requiredForImport = true,
                )
            }
            else -> {
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.READ_EXTERNAL_STORAGE,
                    label = "Read Storage",
                    requiredForExport = true,
                    requiredForImport = true,
                )
                list += RuntimePermissionItem(
                    manifestPermission = Manifest.permission.WRITE_EXTERNAL_STORAGE,
                    label = "Save Exported Videos",
                    requiredForExport = true,
                    requiredForImport = false,
                )
            }
        }
        return list
    }
}
