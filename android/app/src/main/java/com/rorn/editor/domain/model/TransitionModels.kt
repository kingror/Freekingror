package com.rorn.editor.domain.model

/**
 * Rich cinematic transitions supported identically in live OpenGL ES preview and final Media3 export.
 */
enum class TransitionType(val label: String, val shaderModeId: Int) {
    NONE("Cut", 0),
    CROSS_DISSOLVE("Dissolve", 1),
    DIP_TO_BLACK("Dip Black", 2),
    DIP_TO_CYAN("Dip Cyan", 3),
    SLIDE_LEFT("Slide L", 4),
    SLIDE_RIGHT("Slide R", 5),
    SLIDE_UP("Slide U", 6),
    SLIDE_DOWN("Slide D", 7),
    PUSH("Push", 8),
    WIPE_HORIZONTAL("Wipe H", 9),
    WIPE_VERTICAL("Wipe V", 10),
    WIPE_DIAGONAL("Wipe Diag", 11),
    ZOOM_IN("Zoom In", 12),
    ZOOM_OUT("Zoom Out", 13),
    SPIN_WHIP("Spin Whip", 14),
    GLITCH_FLASH("Glitch Flash", 15),
}

/**
 * Independent entry (In) or exit (Out) motion/fade style allowing asymmetric transition choreography.
 */
enum class TransitionPhaseStyle(val label: String) {
    MATCH_MAIN("Match Main"),
    CROSS_DISSOLVE("Dissolve"),
    DIP_TO_BLACK("Dip Black"),
    DIP_TO_CYAN("Dip Cyan"),
    SLIDE_LEFT("Slide L"),
    SLIDE_RIGHT("Slide R"),
    SLIDE_UP("Slide U"),
    SLIDE_DOWN("Slide D"),
    WIPE_HORIZONTAL("Wipe H"),
    WIPE_VERTICAL("Wipe V"),
    WIPE_DIAGONAL("Wipe Diag"),
    ZOOM_IN("Zoom In"),
    ZOOM_OUT("Zoom Out"),
    SPIN_WHIP("Spin Whip"),
    GLITCH_FLASH("Glitch Flash");

    fun resolveFor(main: TransitionType): TransitionType = when (this) {
        MATCH_MAIN -> main
        CROSS_DISSOLVE -> TransitionType.CROSS_DISSOLVE
        DIP_TO_BLACK -> TransitionType.DIP_TO_BLACK
        DIP_TO_CYAN -> TransitionType.DIP_TO_CYAN
        SLIDE_LEFT -> TransitionType.SLIDE_LEFT
        SLIDE_RIGHT -> TransitionType.SLIDE_RIGHT
        SLIDE_UP -> TransitionType.SLIDE_UP
        SLIDE_DOWN -> TransitionType.SLIDE_DOWN
        WIPE_HORIZONTAL -> TransitionType.WIPE_HORIZONTAL
        WIPE_VERTICAL -> TransitionType.WIPE_VERTICAL
        WIPE_DIAGONAL -> TransitionType.WIPE_DIAGONAL
        ZOOM_IN -> TransitionType.ZOOM_IN
        ZOOM_OUT -> TransitionType.ZOOM_OUT
        SPIN_WHIP -> TransitionType.SPIN_WHIP
        GLITCH_FLASH -> TransitionType.GLITCH_FLASH
    }
}

enum class TransitionEasing(val label: String) {
    LINEAR("Linear"),
    EASE_IN("Ease In"),
    EASE_OUT("Ease Out"),
    EASE_IN_OUT("Ease In-Out"),
    SNAPPY("Snappy"),
}

/**
 * Explicit Full-Cycle transition specification persisted per clip layer in Room DB:
 * - Entry / In phase: [inStyle] over [inDurationMs]
 * - Midpoint Hold / Dwell phase: peak intensity sustained for [holdDurationMs]
 * - Exit / Out phase: [outStyle] over [outDurationMs]
 * - Curve shaping: [easing]
 */
data class ClipTransitionSpec(
    val type: TransitionType = TransitionType.NONE,
    val inStyle: TransitionPhaseStyle = TransitionPhaseStyle.MATCH_MAIN,
    val outStyle: TransitionPhaseStyle = TransitionPhaseStyle.MATCH_MAIN,
    val inDurationMs: Long = 350L,
    val holdDurationMs: Long = 150L,
    val outDurationMs: Long = 350L,
    val easing: TransitionEasing = TransitionEasing.EASE_IN_OUT,
) {
    val isActive: Boolean get() = type != TransitionType.NONE
    val totalInCycleMs: Long get() = inDurationMs.coerceAtLeast(0L) + (holdDurationMs.coerceAtLeast(0L) / 2L)
    val totalOutCycleMs: Long get() = outDurationMs.coerceAtLeast(0L) + (holdDurationMs.coerceAtLeast(0L) / 2L)

    companion object {
        val NONE = ClipTransitionSpec()
    }
}
