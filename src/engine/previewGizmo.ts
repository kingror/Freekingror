import type { ClipGroup, TimelineClip, TimelineTrack } from '../types/editor';
import { clamp, evaluateClipEffectiveTransform } from './timelineMath';

export interface GizmoHandlePoint {
  id: 'nw' | 'ne' | 'sw' | 'se' | 'rotate';
  x: number;
  y: number;
}

export interface ClipCanvasBox {
  clipId: string;
  cx: number;
  cy: number;
  boxW: number;
  boxH: number;
  rotationDeg: number;
  scale: number;
  corners: [
    GizmoHandlePoint,
    GizmoHandlePoint,
    GizmoHandlePoint,
    GizmoHandlePoint
  ];
  rotateHandle: GizmoHandlePoint;
}

export type PreviewHitResult =
  | { type: 'rotate'; clipId: string }
  | { type: 'resize'; clipId: string; corner: 'nw' | 'ne' | 'sw' | 'se' }
  | { type: 'move'; clipId: string }
  | null;

export function getClipCanvasBox(
  clip: TimelineClip,
  localTime: number,
  width: number,
  height: number,
  tracks?: TimelineTrack[],
  groups?: ClipGroup[],
  playhead?: number
): ClipCanvasBox {
  const effectivePlayhead = playhead ?? clip.startTime + localTime;
  const tf = evaluateClipEffectiveTransform(
    clip,
    clamp(localTime, 0, clip.duration),
    effectivePlayhead,
    tracks,
    groups
  );
  const safeScale = clamp(tf.scale, 0.15, 4);
  const cx = width / 2 + tf.x * width;
  const cy = height / 2 + tf.y * height;

  const emojiSizeRatio =
    clip.kind === 'emoji'
      ? clamp(((clip.emojiConfig?.size ?? 112) * 1.45) / 1280, 0.08, 0.35)
      : 0;
  const baseW =
    clip.kind === 'emoji'
      ? Math.max(88, width * emojiSizeRatio)
      : clip.kind === 'text'
      ? width * 0.48
      : width * 0.94;
  const baseH =
    clip.kind === 'emoji'
      ? Math.max(88, width * emojiSizeRatio)
      : clip.kind === 'text'
      ? height * 0.18
      : height * 0.94;
  const boxW = Math.max(48, baseW * safeScale);
  const boxH = Math.max(36, baseH * safeScale);

  const rad = (tf.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const toCanvas = (lx: number, ly: number) => ({
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  });

  const hw = boxW / 2;
  const hh = boxH / 2;
  const nw = toCanvas(-hw, -hh);
  const ne = toCanvas(hw, -hh);
  const sw = toCanvas(-hw, hh);
  const se = toCanvas(hw, hh);
  const rotRaw = toCanvas(0, -hh - Math.min(34, Math.max(22, height * 0.06)));

  return {
    clipId: clip.id,
    cx,
    cy,
    boxW,
    boxH,
    rotationDeg: tf.rotation,
    scale: safeScale,
    corners: [
      { id: 'nw', x: nw.x, y: nw.y },
      { id: 'ne', x: ne.x, y: ne.y },
      { id: 'sw', x: sw.x, y: sw.y },
      { id: 'se', x: se.x, y: se.y },
    ],
    rotateHandle: {
      id: 'rotate',
      x: clamp(rotRaw.x, 14, width - 14),
      y: clamp(rotRaw.y, 14, height - 14),
    },
  };
}

/**
 * Hit tests interactive handles of selectedClipId first (rotate + 4 corners),
 * then checks active visual clips from top-most to bottom-most layer.
 * `activeClipsBottomToTop` is expected in compositing order (V1 first, V2, T1 last).
 */
export function hitTestPreviewPoint(params: {
  px: number;
  py: number;
  width: number;
  height: number;
  playhead: number;
  activeClipsBottomToTop: TimelineClip[];
  selectedClipId: string | null;
  handleRadius?: number;
  tracks?: TimelineTrack[];
  groups?: ClipGroup[];
}): PreviewHitResult {
  const {
    px,
    py,
    width,
    height,
    playhead,
    activeClipsBottomToTop,
    selectedClipId,
    handleRadius = 20,
    tracks,
    groups,
  } = params;

  if (selectedClipId) {
    const sel = activeClipsBottomToTop.find((c) => c.id === selectedClipId);
    if (sel && sel.kind !== 'audio') {
      const localT = clamp(playhead - sel.startTime, 0, sel.duration);
      const box = getClipCanvasBox(sel, localT, width, height, tracks, groups, playhead);

      if (Math.hypot(px - box.rotateHandle.x, py - box.rotateHandle.y) <= handleRadius) {
        return { type: 'rotate', clipId: sel.id };
      }
      for (const corner of box.corners) {
        if (Math.hypot(px - corner.x, py - corner.y) <= handleRadius) {
          return {
            type: 'resize',
            clipId: sel.id,
            corner: corner.id as 'nw' | 'ne' | 'sw' | 'se',
          };
        }
      }
    }
  }

  for (let i = activeClipsBottomToTop.length - 1; i >= 0; i--) {
    const clip = activeClipsBottomToTop[i];
    if (clip.kind === 'audio') continue;
    const localT = clamp(playhead - clip.startTime, 0, clip.duration);
    const box = getClipCanvasBox(clip, localT, width, height, tracks, groups, playhead);

    const dx = px - box.cx;
    const dy = py - box.cy;
    const rad = (-box.rotationDeg * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

    if (Math.abs(lx) <= box.boxW / 2 && Math.abs(ly) <= box.boxH / 2) {
      return { type: 'move', clipId: clip.id };
    }
  }

  return null;
}

export interface SnapGuidesState {
  x: boolean;
  y: boolean;
  leftEdge?: boolean;
  rightEdge?: boolean;
  topEdge?: boolean;
  bottomEdge?: boolean;
}

export const EMPTY_SNAP_GUIDES: SnapGuidesState = {
  x: false,
  y: false,
  leftEdge: false,
  rightEdge: false,
  topEdge: false,
  bottomEdge: false,
};

export interface GizmoDragOutput {
  patch: { x?: number; y?: number; scale?: number; rotation?: number };
  snapX: boolean;
  snapY: boolean;
  snapLeftEdge: boolean;
  snapRightEdge: boolean;
  snapTopEdge: boolean;
  snapBottomEdge: boolean;
}

export function screenPointToCanvasPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number
): { px: number; py: number } {
  return {
    px: ((clientX - rect.left) / Math.max(1, rect.width)) * canvasWidth,
    py: ((clientY - rect.top) / Math.max(1, rect.height)) * canvasHeight,
  };
}

function applyCenterAndEdgeSnap(params: {
  rawX: number;
  rawY: number;
  boxHalfNormW: number;
  boxHalfNormH: number;
  snapEnabled: boolean;
}): {
  x: number;
  y: number;
  snapX: boolean;
  snapY: boolean;
  snapLeftEdge: boolean;
  snapRightEdge: boolean;
  snapTopEdge: boolean;
  snapBottomEdge: boolean;
} {
  let nextX = clamp(params.rawX, -1, 1);
  let nextY = clamp(params.rawY, -1, 1);
  let snapX = false;
  let snapY = false;
  let snapLeftEdge = false;
  let snapRightEdge = false;
  let snapTopEdge = false;
  let snapBottomEdge = false;

  if (!params.snapEnabled) {
    return {
      x: Number(nextX.toFixed(3)),
      y: Number(nextY.toFixed(3)),
      snapX,
      snapY,
      snapLeftEdge,
      snapRightEdge,
      snapTopEdge,
      snapBottomEdge,
    };
  }

  const threshold = 0.018;
  const targetLeftCenter = -0.5 + params.boxHalfNormW;
  const targetRightCenter = 0.5 - params.boxHalfNormW;
  const targetTopCenter = -0.5 + params.boxHalfNormH;
  const targetBottomCenter = 0.5 - params.boxHalfNormH;

  if (Math.abs(nextX) <= threshold) {
    nextX = 0;
    snapX = true;
  } else if (Math.abs(nextX - targetLeftCenter) <= threshold) {
    nextX = targetLeftCenter;
    snapLeftEdge = true;
  } else if (Math.abs(nextX - targetRightCenter) <= threshold) {
    nextX = targetRightCenter;
    snapRightEdge = true;
  }

  if (Math.abs(nextY) <= threshold) {
    nextY = 0;
    snapY = true;
  } else if (Math.abs(nextY - targetTopCenter) <= threshold) {
    nextY = targetTopCenter;
    snapTopEdge = true;
  } else if (Math.abs(nextY - targetBottomCenter) <= threshold) {
    nextY = targetBottomCenter;
    snapBottomEdge = true;
  }

  return {
    x: Number(nextX.toFixed(3)),
    y: Number(nextY.toFixed(3)),
    snapX,
    snapY,
    snapLeftEdge,
    snapRightEdge,
    snapTopEdge,
    snapBottomEdge,
  };
}

export function computeGizmoDragUpdate(params: {
  mode: 'move' | 'resize' | 'rotate';
  origTransform: { x: number; y: number; scale: number; rotation: number };
  origCenterX: number;
  origCenterY: number;
  startCanvasX: number;
  startCanvasY: number;
  currCanvasX: number;
  currCanvasY: number;
  width: number;
  height: number;
  boxWidth?: number;
  boxHeight?: number;
  snapToCenter?: boolean;
}): GizmoDragOutput {
  const {
    mode,
    origTransform,
    origCenterX,
    origCenterY,
    startCanvasX,
    startCanvasY,
    currCanvasX,
    currCanvasY,
    width,
    height,
    boxWidth,
    boxHeight,
    snapToCenter = true,
  } = params;

  if (mode === 'move') {
    const dx = (currCanvasX - startCanvasX) / Math.max(1, width);
    const dy = (currCanvasY - startCanvasY) / Math.max(1, height);
    const halfNormW = boxWidth ? clamp(boxWidth / (2 * Math.max(1, width)), 0.05, 0.5) : 0.47;
    const halfNormH = boxHeight ? clamp(boxHeight / (2 * Math.max(1, height)), 0.05, 0.5) : 0.47;
    const snapped = applyCenterAndEdgeSnap({
      rawX: origTransform.x + dx,
      rawY: origTransform.y + dy,
      boxHalfNormW: halfNormW,
      boxHalfNormH: halfNormH,
      snapEnabled: snapToCenter,
    });

    return {
      patch: {
        x: snapped.x,
        y: snapped.y,
      },
      snapX: snapped.snapX,
      snapY: snapped.snapY,
      snapLeftEdge: snapped.snapLeftEdge,
      snapRightEdge: snapped.snapRightEdge,
      snapTopEdge: snapped.snapTopEdge,
      snapBottomEdge: snapped.snapBottomEdge,
    };
  }

  if (mode === 'resize') {
    const startDist = Math.max(14, Math.hypot(startCanvasX - origCenterX, startCanvasY - origCenterY));
    const currDist = Math.max(8, Math.hypot(currCanvasX - origCenterX, currCanvasY - origCenterY));
    const ratio = currDist / startDist;
    const nextScale = clamp(origTransform.scale * ratio, 0.2, 3.0);
    return {
      patch: { scale: Number(nextScale.toFixed(3)) },
      snapX: false,
      snapY: false,
      snapLeftEdge: false,
      snapRightEdge: false,
      snapTopEdge: false,
      snapBottomEdge: false,
    };
  }

  // rotate: top handle sits at -90 degrees relative to center when rotation=0
  const rawAngleDeg =
    (Math.atan2(currCanvasY - origCenterY, currCanvasX - origCenterX) * 180) / Math.PI + 90;
  let normalized = ((rawAngleDeg + 180) % 360 + 360) % 360 - 180;
  if (snapToCenter) {
    for (const snapDeg of [-180, -90, 0, 90, 180]) {
      if (Math.abs(normalized - snapDeg) <= 3) {
        normalized = snapDeg;
        break;
      }
    }
  }
  return {
    patch: { rotation: Math.round(normalized) },
    snapX: false,
    snapY: false,
    snapLeftEdge: false,
    snapRightEdge: false,
    snapTopEdge: false,
    snapBottomEdge: false,
  };
}

/**
 * Pure two-finger pinch-to-scale & simultaneous midpoint pan calculator for mobile preview touch.
 */
export function computePinchTransformUpdate(params: {
  origTransform: { x: number; y: number; scale: number; rotation: number };
  startDistPx: number;
  currDistPx: number;
  startMidCanvasX: number;
  startMidCanvasY: number;
  currMidCanvasX: number;
  currMidCanvasY: number;
  width: number;
  height: number;
  baseBoxWidth: number;
  baseBoxHeight: number;
  snapEnabled?: boolean;
}): GizmoDragOutput {
  const safeStartDist = Math.max(12, params.startDistPx);
  const ratio = Math.max(0.15, params.currDistPx) / safeStartDist;
  const nextScale = clamp(params.origTransform.scale * ratio, 0.2, 3.0);

  const scaleFactor = nextScale / Math.max(0.15, params.origTransform.scale);
  const halfNormW = clamp(
    (params.baseBoxWidth * scaleFactor) / (2 * Math.max(1, params.width)),
    0.05,
    0.6
  );
  const halfNormH = clamp(
    (params.baseBoxHeight * scaleFactor) / (2 * Math.max(1, params.height)),
    0.05,
    0.6
  );

  const dx = (params.currMidCanvasX - params.startMidCanvasX) / Math.max(1, params.width);
  const dy = (params.currMidCanvasY - params.startMidCanvasY) / Math.max(1, params.height);

  const snapped = applyCenterAndEdgeSnap({
    rawX: params.origTransform.x + dx,
    rawY: params.origTransform.y + dy,
    boxHalfNormW: halfNormW,
    boxHalfNormH: halfNormH,
    snapEnabled: params.snapEnabled ?? true,
  });

  return {
    patch: {
      x: snapped.x,
      y: snapped.y,
      scale: Number(nextScale.toFixed(3)),
    },
    snapX: snapped.snapX,
    snapY: snapped.snapY,
    snapLeftEdge: snapped.snapLeftEdge,
    snapRightEdge: snapped.snapRightEdge,
    snapTopEdge: snapped.snapTopEdge,
    snapBottomEdge: snapped.snapBottomEdge,
  };
}

