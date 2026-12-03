package com.rorn.editor.presentation.ui

import android.opengl.GLSurfaceView
import android.os.SystemClock
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.rorn.editor.R
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.model.PreviewResolutionTier
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.domain.model.ProxyMode
import com.rorn.editor.engine.gl.RornPreviewGlRenderer
import com.rorn.editor.presentation.i18n.RornLtrVideoStageProvider
import com.rorn.editor.presentation.theme.RornNeonPalette
import com.rorn.editor.presentation.viewmodel.PreviewEditorUiState
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * Pure-black (#000000) interactive OpenGL ES preview stage with:
 * - Zero-allocation OpenGL frame rendering (`GLSurfaceView.RENDERMODE_WHEN_DIRTY`)
 * - 1-finger drag + 2-finger pinch-to-scale (locked or freeform X/Y) + corner handle resize + double-tap reset
 * - Interactive non-destructive A/B Split Wipe (Raw Before vs Graded/Transformed After)
 * - Live alignment/safe-zone guides and #00F3FF/#00FFFF bounds visible ONLY while touching/transforming
 */
@Composable
fun InteractivePreviewCanvas(
    uiState: PreviewEditorUiState,
    onAttachVideoSurface: (android.view.Surface) -> Unit,
    onTouchDown: (touchX: Float, touchY: Float, viewport: PreviewViewportFrame) -> Unit,
    onTransformGesture: (
        centroidX: Float,
        centroidY: Float,
        panX: Float,
        panY: Float,
        zoom: Float,
        viewport: PreviewViewportFrame,
        zoomXFactor: Float,
        zoomYFactor: Float,
    ) -> Unit,
    onGestureEnd: () -> Unit,
    onDoubleTapReset: (touchX: Float, touchY: Float, viewport: PreviewViewportFrame) -> Unit,
    onMicroNudge: (deltaNormX: Float, deltaNormY: Float, deltaScale: Float) -> Unit,
    onToggleAspectLock: () -> Unit,
    onResetCenter: () -> Unit,
    onSplitWipePositionChanged: (Float) -> Unit = {},
    onRenderError: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val viewConfig = LocalViewConfiguration.current
    val density = LocalDensity.current
    var containerSize by remember { mutableStateOf(IntSize(1, 1)) }
    var glSurfaceViewRef by remember { mutableStateOf<GLSurfaceView?>(null) }

    val glRenderer = remember {
        RornPreviewGlRenderer(
            onVideoSurfaceReady = onAttachVideoSurface,
            onRequestRender = { glSurfaceViewRef?.requestRender() },
            onRenderError = onRenderError,
        )
    }

    val viewportFrame = remember(containerSize, uiState.projectAspectRatio) {
        CoordinateMapper.computeViewportFrame(
            containerWidthPx = containerSize.width.toFloat(),
            containerHeightPx = containerSize.height.toFloat(),
            projectAspectRatio = uiState.projectAspectRatio,
        )
    }

    val guideAlpha by animateFloatAsState(
        targetValue = if (uiState.isTransformGuidesVisible) 1f else 0f,
        animationSpec = tween(durationMillis = if (uiState.isTransformGuidesVisible) 80 else 260),
        label = "rorn_guide_fade",
    )

    LaunchedEffect(
        uiState.visibleLayers,
        uiState.projectAspectRatio,
        uiState.resolutionTier,
        uiState.activeColorGrade,
        uiState.positionMs,
        uiState.splitWipe,
        uiState.proxyMode,
    ) {
        glRenderer.updateSceneState(
            layers = uiState.visibleLayers,
            projectAspectRatio = uiState.projectAspectRatio,
            resolutionTier = uiState.resolutionTier,
            colorGrade = uiState.activeColorGrade,
            playbackPositionMs = uiState.positionMs,
            splitWipe = uiState.splitWipe,
            proxyMode = uiState.proxyMode,
        )
    }

    DisposableEffect(lifecycleOwner, glSurfaceViewRef, glRenderer) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> glSurfaceViewRef?.onPause()
                Lifecycle.Event.ON_RESUME -> glSurfaceViewRef?.onResume()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            onGestureEnd()
            glSurfaceViewRef?.queueEvent {
                glRenderer.releaseGlResourcesOnGlThread()
            }
            glRenderer.releaseMainThreadResources()
        }
    }

    RornLtrVideoStageProvider {
        Box(
            modifier = modifier
                .background(RornNeonPalette.PureBlack)
                .onSizeChanged { containerSize = it },
        ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = {
                GLSurfaceView(context).apply {
                    setEGLContextClientVersion(2)
                    preserveEGLContextOnPause = true
                    setRenderer(glRenderer)
                    renderMode = GLSurfaceView.RENDERMODE_WHEN_DIRTY
                    glSurfaceViewRef = this
                }
            },
        )

        val latestViewport by rememberUpdatedState(viewportFrame)
        val latestWipePos by rememberUpdatedState(uiState.splitWipe.positionFraction)
        val dashEffect = remember { PathEffect.dashPathEffect(floatArrayOf(12f, 8f), 0f) }
        val safeDashEffect = remember { PathEffect.dashPathEffect(floatArrayOf(6f, 6f), 0f) }

        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(viewConfig) {
                    var lastTapUpMs = 0L
                    var lastTapPos = Offset.Zero

                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val downPos = down.position
                        var totalMovementPx = 0f
                        var isMultiTouch = false
                        onTouchDown(downPos.x, downPos.y, latestViewport)

                        try {
                            do {
                                val event = awaitPointerEvent()
                                val pressed = event.changes.filter { it.pressed }
                                if (event.changes.size > 1) {
                                    isMultiTouch = true
                                }
                                val zoom = event.calculateZoom()
                                val pan = event.calculatePan()
                                val centroid = event.calculateCentroid(useCurrent = true)
                                totalMovementPx += hypot(pan.x, pan.y)

                                val (zoomX, zoomY) = if (pressed.size >= 2) {
                                    val prevSpanX = pressed.maxOf { it.previousPosition.x } - pressed.minOf { it.previousPosition.x }
                                    val curSpanX = pressed.maxOf { it.position.x } - pressed.minOf { it.position.x }
                                    val prevSpanY = pressed.maxOf { it.previousPosition.y } - pressed.minOf { it.previousPosition.y }
                                    val curSpanY = pressed.maxOf { it.position.y } - pressed.minOf { it.position.y }
                                    val zx = if (prevSpanX > 18f && curSpanX > 4f) {
                                        (curSpanX / prevSpanX).coerceIn(0.5f, 2.0f)
                                    } else {
                                        zoom
                                    }
                                    val zy = if (prevSpanY > 18f && curSpanY > 4f) {
                                        (curSpanY / prevSpanY).coerceIn(0.5f, 2.0f)
                                    } else {
                                        zoom
                                    }
                                    zx to zy
                                } else {
                                    zoom to zoom
                                }

                                if (pan != Offset.Zero || zoom != 1f || zoomX != 1f || zoomY != 1f) {
                                    onTransformGesture(
                                        centroid.x,
                                        centroid.y,
                                        pan.x,
                                        pan.y,
                                        zoom,
                                        latestViewport,
                                        zoomX,
                                        zoomY,
                                    )
                                }
                                event.changes.forEach { change ->
                                    if (change.positionChanged()) {
                                        change.consume()
                                    }
                                }
                            } while (pressed.isNotEmpty())
                        } finally {
                            onGestureEnd()
                        }

                        val nowMs = SystemClock.uptimeMillis()
                        val wasCleanTap = !isMultiTouch && totalMovementPx <= viewConfig.touchSlop
                        if (wasCleanTap) {
                            val withinTime = nowMs - lastTapUpMs <= viewConfig.doubleTapTimeoutMillis
                            val withinDist = hypot(
                                downPos.x - lastTapPos.x,
                                downPos.y - lastTapPos.y,
                            ) <= viewConfig.touchSlop * 3f
                            if (withinTime && withinDist) {
                                onDoubleTapReset(downPos.x, downPos.y, latestViewport)
                                lastTapUpMs = 0L
                            } else {
                                lastTapUpMs = nowMs
                                lastTapPos = downPos
                            }
                        } else {
                            lastTapUpMs = 0L
                        }
                    }
                },
        ) {
            if (guideAlpha > 0.01f) {
                drawProjectSafeZones(latestViewport, guideAlpha, safeDashEffect)
                drawSnapGuides(uiState, latestViewport, guideAlpha, dashEffect)
                drawActiveSelectionGizmo(uiState, latestViewport, guideAlpha)
            }

            if (uiState.splitWipe.enabled) {
                val wipeX = latestViewport.leftPx +
                    latestViewport.widthPx * uiState.splitWipe.positionFraction.coerceIn(0.05f, 0.95f)
                drawLine(
                    color = RornNeonPalette.NeonCyanGlow,
                    start = Offset(wipeX, latestViewport.topPx),
                    end = Offset(wipeX, latestViewport.bottomPx),
                    strokeWidth = 8f,
                )
                drawLine(
                    color = RornNeonPalette.NeonCyan,
                    start = Offset(wipeX, latestViewport.topPx),
                    end = Offset(wipeX, latestViewport.bottomPx),
                    strokeWidth = 2.5f,
                )
            }
        }

        // Interactive A/B Split Wipe Divider Grab Strip (doesn't block clip gestures outside the handle)
        if (uiState.splitWipe.enabled && viewportFrame.widthPx > 10f) {
            val wipeXPx = viewportFrame.leftPx +
                viewportFrame.widthPx * uiState.splitWipe.positionFraction.coerceIn(0.05f, 0.95f)
            val handleWidthPx = with(density) { 36.dp.toPx() }
            val handleXOffset = (wipeXPx - handleWidthPx * 0.5f).roundToInt()

            Box(
                modifier = Modifier
                    .offset { IntOffset(handleXOffset, 0) }
                    .width(36.dp)
                    .fillMaxHeight()
                    .pointerInput(latestViewport) {
                        detectHorizontalDragGestures { change, dragAmount ->
                            change.consume()
                            val vw = latestViewport.widthPx.coerceAtLeast(1f)
                            val nextFrac = (latestWipePos + dragAmount / vw).coerceIn(0.05f, 0.95f)
                            onSplitWipePositionChanged(nextFrac)
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .width(6.dp)
                        .height(34.dp)
                        .clip(RoundedCornerShape(3.dp))
                        .background(RornNeonPalette.PureBlack.copy(alpha = 0.9f))
                        .border(1.5.dp, RornNeonPalette.NeonCyan, RoundedCornerShape(3.dp)),
                )
            }

            // BEFORE / AFTER split badge near top-center
            Row(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 8.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(RornNeonPalette.PureBlack.copy(alpha = 0.84f))
                    .border(1.dp, RornNeonPalette.NeonCyan.copy(alpha = 0.65f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = stringResource(R.string.preview_split_raw),
                    color = RornNeonPalette.HudTextMuted,
                    fontSize = 9.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = stringResource(
                        R.string.preview_split_ab,
                        (uiState.splitWipe.positionFraction * 100f).roundToInt(),
                    ),
                    color = RornNeonPalette.NeonCyan,
                    fontSize = 9.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = stringResource(R.string.preview_split_after),
                    color = RornNeonPalette.NeonBlue,
                    fontSize = 9.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        // Top-Left Compact Neon HUD Indicator
        uiState.selectedLayer?.let { selected ->
            val tf = selected.transform
            val tierTag = when (uiState.resolutionTier) {
                PreviewResolutionTier.PROXY_DRAFT -> stringResource(
                    if (uiState.isGeneratingProxy) R.string.preview_tier_proxy_gen else R.string.preview_tier_proxy,
                )
                PreviewResolutionTier.INTERACTIVE -> stringResource(R.string.preview_tier_scrub)
                PreviewResolutionTier.PLAYBACK -> stringResource(R.string.preview_tier_live)
                PreviewResolutionTier.FULL_HD -> stringResource(
                    if (uiState.proxyMode == ProxyMode.OFF) R.string.preview_tier_orig_hd else R.string.preview_tier_hd,
                )
            }
            val scaleText = if (tf.aspectLocked) {
                "${(tf.scaleX * 100f).roundToInt()}%"
            } else {
                "${(tf.scaleX * 100f).roundToInt()}×${(tf.scaleY * 100f).roundToInt()}%"
            }
            val lockTag = stringResource(if (tf.aspectLocked) R.string.rail_lock else R.string.rail_free)

            Text(
                text = "$scaleText · X ${(tf.x * 100f).roundToInt()} Y ${(tf.y * 100f).roundToInt()} · $lockTag · $tierTag",
                color = RornNeonPalette.NeonCyan,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(8.dp)
                    .background(
                        color = RornNeonPalette.PureBlack.copy(alpha = 0.82f),
                        shape = RoundedCornerShape(6.dp),
                    )
                    .border(
                        width = 1.dp,
                        color = RornNeonPalette.NeonBlue.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(6.dp),
                    )
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }

        // Temporary Hold-to-Compare Bypass Indicator
        AnimatedVisibility(
            visible = uiState.isBypassingGrade,
            enter = fadeIn(tween(80)),
            exit = fadeOut(tween(140)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 8.dp),
        ) {
            Text(
                text = stringResource(R.string.preview_bypass_badge),
                color = RornNeonPalette.PureBlack,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                modifier = Modifier
                    .background(RornNeonPalette.NeonCyan, RoundedCornerShape(6.dp))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }

        // Compact Micro-Nudge + Aspect Lock Pad (Top-Right when enabled)
        AnimatedVisibility(
            visible = uiState.nudgePadVisible && uiState.selectedLayer != null,
            enter = fadeIn(tween(120)),
            exit = fadeOut(tween(160)),
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(8.dp),
        ) {
            MicroNudgeOverlayPad(
                aspectLocked = uiState.isAspectRatioLocked,
                onNudge = onMicroNudge,
                onToggleAspectLock = onToggleAspectLock,
                onResetCenter = onResetCenter,
            )
        }
        }
    }
}

@Composable
private fun MicroNudgeOverlayPad(
    aspectLocked: Boolean,
    onNudge: (deltaNormX: Float, deltaNormY: Float, deltaScale: Float) -> Unit,
    onToggleAspectLock: () -> Unit,
    onResetCenter: () -> Unit,
) {
    val posStep = CoordinateMapper.MICRO_NUDGE_POS_STEP
    val scaleStep = CoordinateMapper.MICRO_NUDGE_SCALE_STEP

    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(RornNeonPalette.PureBlack.copy(alpha = 0.78f))
            .border(1.dp, RornNeonPalette.NeonBlue.copy(alpha = 0.55f), RoundedCornerShape(10.dp))
            .padding(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            NudgeMiniButton(label = "←") { onNudge(-posStep, 0f, 0f) }
            NudgeMiniButton(label = "↑") { onNudge(0f, -posStep, 0f) }
            NudgeMiniButton(label = "↓") { onNudge(0f, posStep, 0f) }
            NudgeMiniButton(label = "→") { onNudge(posStep, 0f, 0f) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            NudgeMiniButton(label = "−") { onNudge(0f, 0f, -scaleStep) }
            NudgeMiniButton(label = "+") { onNudge(0f, 0f, scaleStep) }
            NudgeMiniButton(
                label = stringResource(if (aspectLocked) R.string.rail_lock else R.string.rail_free),
                active = aspectLocked,
                onClick = onToggleAspectLock,
            )
            NudgeMiniButton(label = "1.0x", onClick = onResetCenter)
        }
    }
}

@Composable
private fun NudgeMiniButton(
    label: String,
    active: Boolean = false,
    onClick: () -> Unit,
) {
    Text(
        text = label,
        color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.HudTextPrimary,
        fontSize = 10.sp,
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Bold,
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(
                if (active) RornNeonPalette.NeonCyan.copy(alpha = 0.16f)
                else RornNeonPalette.StudioVoid,
            )
            .border(
                width = 1.dp,
                color = if (active) RornNeonPalette.NeonCyan else RornNeonPalette.DockBorder,
                shape = RoundedCornerShape(6.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 7.dp, vertical = 4.dp),
    )
}

private fun DrawScope.drawProjectSafeZones(
    viewport: PreviewViewportFrame,
    alpha: Float,
    safeDashEffect: PathEffect,
) {
    // Outer active canvas edge in #00F3FF
    drawRect(
        color = RornNeonPalette.NeonBlue.copy(alpha = 0.55f * alpha),
        topLeft = Offset(viewport.leftPx, viewport.topPx),
        size = Size(viewport.widthPx, viewport.heightPx),
        style = Stroke(width = 1.75f),
    )

    // Action-safe (92%) and Title-safe (84%) translucent Neon Blue guides
    val actionInsetX = viewport.widthPx * 0.04f
    val actionInsetY = viewport.heightPx * 0.04f
    drawRect(
        color = RornNeonPalette.NeonBlue.copy(alpha = 0.28f * alpha),
        topLeft = Offset(viewport.leftPx + actionInsetX, viewport.topPx + actionInsetY),
        size = Size(viewport.widthPx - actionInsetX * 2f, viewport.heightPx - actionInsetY * 2f),
        style = Stroke(width = 1.2f, pathEffect = safeDashEffect),
    )

    val titleInsetX = viewport.widthPx * 0.08f
    val titleInsetY = viewport.heightPx * 0.08f
    drawRect(
        color = RornNeonPalette.NeonCyan.copy(alpha = 0.24f * alpha),
        topLeft = Offset(viewport.leftPx + titleInsetX, viewport.topPx + titleInsetY),
        size = Size(viewport.widthPx - titleInsetX * 2f, viewport.heightPx - titleInsetY * 2f),
        style = Stroke(width = 1f, pathEffect = safeDashEffect),
    )

    // Center crosshair ticks in subtle Neon Blue
    drawLine(
        color = RornNeonPalette.NeonBlue.copy(alpha = 0.35f * alpha),
        start = Offset(viewport.centerXPx - 14f, viewport.centerYPx),
        end = Offset(viewport.centerXPx + 14f, viewport.centerYPx),
        strokeWidth = 1.5f,
    )
    drawLine(
        color = RornNeonPalette.NeonBlue.copy(alpha = 0.35f * alpha),
        start = Offset(viewport.centerXPx, viewport.centerYPx - 14f),
        end = Offset(viewport.centerXPx, viewport.centerYPx + 14f),
        strokeWidth = 1.5f,
    )
}

private fun DrawScope.drawSnapGuides(
    uiState: PreviewEditorUiState,
    viewport: PreviewViewportFrame,
    alpha: Float,
    dashEffect: PathEffect,
) {
    val guides = uiState.snapGuides
    if (!guides.hasAnyGuide) return

    val strokeWidth = 2.5f
    val cyan = RornNeonPalette.NeonCyan.copy(alpha = alpha)

    if (guides.centerX) {
        drawLine(
            color = cyan,
            start = Offset(viewport.centerXPx, viewport.topPx),
            end = Offset(viewport.centerXPx, viewport.bottomPx),
            strokeWidth = strokeWidth,
            pathEffect = dashEffect,
        )
    }
    if (guides.centerY) {
        drawLine(
            color = cyan,
            start = Offset(viewport.leftPx, viewport.centerYPx),
            end = Offset(viewport.rightPx, viewport.centerYPx),
            strokeWidth = strokeWidth,
            pathEffect = dashEffect,
        )
    }
    if (guides.leftEdge) {
        drawLine(
            color = cyan,
            start = Offset(viewport.leftPx, viewport.topPx),
            end = Offset(viewport.leftPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
    if (guides.rightEdge) {
        drawLine(
            color = cyan,
            start = Offset(viewport.rightPx, viewport.topPx),
            end = Offset(viewport.rightPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
    if (guides.topEdge) {
        drawLine(
            color = cyan,
            start = Offset(viewport.leftPx, viewport.topPx),
            end = Offset(viewport.rightPx, viewport.topPx),
            strokeWidth = 3f,
        )
    }
    if (guides.bottomEdge) {
        drawLine(
            color = cyan,
            start = Offset(viewport.leftPx, viewport.bottomPx),
            end = Offset(viewport.rightPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
}

private fun DrawScope.drawActiveSelectionGizmo(
    uiState: PreviewEditorUiState,
    viewport: PreviewViewportFrame,
    alpha: Float,
) {
    val selected = uiState.selectedLayer ?: return
    val corners = CoordinateMapper.computeScreenCorners(
        transform = selected.transform,
        viewport = viewport,
        projectAspectRatio = uiState.projectAspectRatio,
        layerMediaAspectRatio = selected.mediaAspectRatio,
    )
    // Order: TL(0,1), TR(2,3), BL(4,5), BR(6,7)
    val path = Path().apply {
        moveTo(corners[0], corners[1])
        lineTo(corners[2], corners[3])
        lineTo(corners[6], corners[7])
        lineTo(corners[4], corners[5])
        close()
    }
    // Outer soft glow + crisp #00F3FF Neon Blue selection border
    drawPath(
        path = path,
        color = RornNeonPalette.NeonBlueGlow.copy(alpha = 0.2f * alpha),
        style = Stroke(width = 7f),
    )
    drawPath(
        path = path,
        color = RornNeonPalette.NeonBlue.copy(alpha = alpha),
        style = Stroke(width = 2.5f),
    )

    // 4 Corner Resize Handles in #00FFFF Neon Cyan with #000000 inner core
    val handleRadius = 11f
    for (i in 0 until 4) {
        val hx = corners[i * 2]
        val hy = corners[i * 2 + 1]
        drawCircle(
            color = RornNeonPalette.NeonCyanGlow.copy(alpha = 0.25f * alpha),
            radius = handleRadius + 5f,
            center = Offset(hx, hy),
        )
        drawCircle(
            color = RornNeonPalette.NeonCyan.copy(alpha = alpha),
            radius = handleRadius,
            center = Offset(hx, hy),
        )
        drawCircle(
            color = RornNeonPalette.PureBlack.copy(alpha = alpha),
            radius = handleRadius - 4f,
            center = Offset(hx, hy),
        )
    }
}
