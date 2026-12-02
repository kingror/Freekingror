package com.rorn.editor.presentation.ui

import android.opengl.GLSurfaceView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.rorn.editor.domain.math.CoordinateMapper
import com.rorn.editor.domain.model.PreviewViewportFrame
import com.rorn.editor.engine.gl.RornPreviewGlRenderer
import com.rorn.editor.presentation.theme.RornNeonPalette
import com.rorn.editor.presentation.viewmodel.PreviewEditorUiState
import kotlin.math.roundToInt

/**
 * Pure-black (#000000) interactive OpenGL ES preview stage with:
 * - Zero-allocation OpenGL frame rendering (`GLSurfaceView.RENDERMODE_WHEN_DIRTY`)
 * - 1-finger drag + 2-finger pinch-to-scale + corner handle resize
 * - Neon Blue (#00F3FF) active bounding frame & Neon Cyan (#00FFFF) corner handles + snap guides
 * - Live compact coordinate HUD chip showing scale%, X/Y offset, and resolution tier.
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
    ) -> Unit,
    onGestureEnd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var containerSize by remember { mutableStateOf(IntSize(1, 1)) }
    var glSurfaceViewRef by remember { mutableStateOf<GLSurfaceView?>(null) }

    val glRenderer = remember {
        RornPreviewGlRenderer(
            onVideoSurfaceReady = onAttachVideoSurface,
            onRequestRender = { glSurfaceViewRef?.requestRender() },
        )
    }

    val viewportFrame = remember(containerSize, uiState.projectAspectRatio) {
        CoordinateMapper.computeViewportFrame(
            containerWidthPx = containerSize.width.toFloat(),
            containerHeightPx = containerSize.height.toFloat(),
            projectAspectRatio = uiState.projectAspectRatio,
        )
    }

    LaunchedEffect(
        uiState.visibleLayers,
        uiState.projectAspectRatio,
        uiState.resolutionTier,
        uiState.activeColorGrade,
    ) {
        glRenderer.updateSceneState(
            layers = uiState.visibleLayers,
            projectAspectRatio = uiState.projectAspectRatio,
            resolutionTier = uiState.resolutionTier,
            colorGrade = uiState.activeColorGrade,
        )
    }

    DisposableEffect(Unit) {
        onDispose {
            glRenderer.release()
        }
    }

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

        // Interactive Neon Gizmo + Snap Guides + Multi-Touch Gesture Surface
        val latestViewport by rememberUpdatedState(viewportFrame)
        val dashEffect = remember { PathEffect.dashPathEffect(floatArrayOf(12f, 8f), 0f) }

        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        onTouchDown(down.position.x, down.position.y, latestViewport)

                        do {
                            val event = awaitPointerEvent()
                            val zoom = event.calculateZoom()
                            val pan = event.calculatePan()
                            val centroid = event.calculateCentroid(useCurrent = true)

                            if (pan != Offset.Zero || zoom != 1f) {
                                onTransformGesture(
                                    centroid.x,
                                    centroid.y,
                                    pan.x,
                                    pan.y,
                                    zoom,
                                    latestViewport,
                                )
                            }
                            event.changes.forEach { change ->
                                if (change.positionChanged()) {
                                    change.consume()
                                }
                            }
                        } while (event.changes.any { it.pressed })

                        onGestureEnd()
                    }
                },
        ) {
            drawProjectFrameOutline(latestViewport)
            drawSnapGuides(uiState, latestViewport, dashEffect)
            if (!uiState.isPlaying) {
                drawActiveSelectionGizmo(uiState, latestViewport)
            }
        }

        // Top-Left Compact Neon HUD Indicator
        uiState.selectedLayer?.let { selected ->
            val tf = selected.transform
            val tierTag = when (uiState.resolutionTier) {
                com.rorn.editor.domain.model.PreviewResolutionTier.INTERACTIVE -> "SCRUB 0.65x"
                com.rorn.editor.domain.model.PreviewResolutionTier.PLAYBACK -> "LIVE 0.85x"
                com.rorn.editor.domain.model.PreviewResolutionTier.FULL_HD -> "HD 1.0x"
            }
            Text(
                text = "${(tf.scale * 100f).roundToInt()}% · X ${(tf.x * 100f).roundToInt()} Y ${(tf.y * 100f).roundToInt()} · $tierTag",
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
    }
}

private fun DrawScope.drawProjectFrameOutline(viewport: PreviewViewportFrame) {
    drawRect(
        color = RornNeonPalette.NeonBlue.copy(alpha = 0.35f),
        topLeft = Offset(viewport.leftPx, viewport.topPx),
        size = Size(viewport.widthPx, viewport.heightPx),
        style = Stroke(width = 1.5f),
    )
}

private fun DrawScope.drawSnapGuides(
    uiState: PreviewEditorUiState,
    viewport: PreviewViewportFrame,
    dashEffect: PathEffect,
) {
    val guides = uiState.snapGuides
    if (!guides.hasAnyGuide) return

    val strokeWidth = 2.5f
    if (guides.centerX) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.centerXPx, viewport.topPx),
            end = Offset(viewport.centerXPx, viewport.bottomPx),
            strokeWidth = strokeWidth,
            pathEffect = dashEffect,
        )
    }
    if (guides.centerY) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.leftPx, viewport.centerYPx),
            end = Offset(viewport.rightPx, viewport.centerYPx),
            strokeWidth = strokeWidth,
            pathEffect = dashEffect,
        )
    }
    if (guides.leftEdge) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.leftPx, viewport.topPx),
            end = Offset(viewport.leftPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
    if (guides.rightEdge) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.rightPx, viewport.topPx),
            end = Offset(viewport.rightPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
    if (guides.topEdge) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.leftPx, viewport.topPx),
            end = Offset(viewport.rightPx, viewport.topPx),
            strokeWidth = 3f,
        )
    }
    if (guides.bottomEdge) {
        drawLine(
            color = RornNeonPalette.NeonCyan,
            start = Offset(viewport.leftPx, viewport.bottomPx),
            end = Offset(viewport.rightPx, viewport.bottomPx),
            strokeWidth = 3f,
        )
    }
}

private fun DrawScope.drawActiveSelectionGizmo(
    uiState: PreviewEditorUiState,
    viewport: PreviewViewportFrame,
) {
    val selected = uiState.selectedLayer ?: return
    val corners = CoordinateMapper.computeScreenCorners(selected.transform, viewport)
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
        color = RornNeonPalette.NeonBlueGlow,
        style = Stroke(width = 7f),
    )
    drawPath(
        path = path,
        color = RornNeonPalette.NeonBlue,
        style = Stroke(width = 2.5f),
    )

    // 4 Corner Resize Handles in #00FFFF Neon Cyan with #000000 inner core
    val handleRadius = 11f
    for (i in 0 until 4) {
        val hx = corners[i * 2]
        val hy = corners[i * 2 + 1]
        drawCircle(
            color = RornNeonPalette.NeonCyanGlow,
            radius = handleRadius + 5f,
            center = Offset(hx, hy),
        )
        drawCircle(
            color = RornNeonPalette.NeonCyan,
            radius = handleRadius,
            center = Offset(hx, hy),
        )
        drawCircle(
            color = RornNeonPalette.PureBlack,
            radius = handleRadius - 4f,
            center = Offset(hx, hy),
        )
    }
}
