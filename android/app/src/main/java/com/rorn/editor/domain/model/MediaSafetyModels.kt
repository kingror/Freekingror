package com.rorn.editor.domain.model

/**
 * Describes a missing, moved, deleted, or revoked-permission source file referenced
 * by a clip or freeze-frame snapshot in the current project.
 */
data class MissingMediaIssue(
    val clipId: String,
    val clipLabel: String,
    val expectedUri: String,
    val isFreezeSnapshot: Boolean,
)

/**
 * Result of inspecting a replacement or imported media URI for display aspect ratio parity.
 */
data class MediaProbeResult(
    val accessible: Boolean,
    val aspectRatio: Float? = null,
)
