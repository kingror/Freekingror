import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Crown,
  Expand,
  Grid,
  Magnet,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Pipette,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Shrink,
  SkipBack,
  SlidersHorizontal,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  ClipGroup,
  MediaAsset,
  TimelineClip,
  TimelineTrack,
  TransitionType,
  VfxConfig,
} from '../types/editor';
import { MediaElementCache, renderCompositeFrame } from '../engine/compositor';
import { planAheadOfTimeDecodeTargets } from '../engine/framePreloader';
import {
  LUT_PRESETS,
  buildCanvasFilterString,
  rgbToHex,
  type HistogramData,
} from '../engine/colorEngine';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_VFX,
  clamp,
  evaluateClipEffectiveTransform,
  formatTimecode,
} from '../engine/timelineMath';
import {
  EMPTY_SNAP_GUIDES,
  computeGizmoDragUpdate,
  computePinchTransformUpdate,
  getClipCanvasBox,
  hitTestPreviewPoint,
  screenPointToCanvasPoint,
  type SnapGuidesState,
} from '../engine/previewGizmo';
import {
  resolvePreviewRenderDimensions,
  shouldEmitThrottledFrame,
} from '../engine/previewPerformance';
import type { LiveAudioLevelSnapshot } from '../engine/audioEngine';
import { captureCanvasThumbnailDataUrl } from '../engine/projectStorage';
import type { WatermarkSettings } from '../engine/watermark';
import { HistogramScope } from './HistogramScope';

interface PreviewStageProps {
  playhead: number;
  totalDuration: number;
  isPlaying: boolean;
  playbackRate: number;
  loopEnabled: boolean;
  aspectRatio: AspectRatio;
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  groups?: ClipGroup[];
  assets: MediaAsset[];
  cache: MediaElementCache;
  selectedClip: TimelineClip | null;
  eyedropperActive: boolean;
  showSafeMargins: boolean;
  showScopes: boolean;
  previewExpanded?: boolean;
  onTogglePreviewExpanded?: () => void;
  getLiveAudioLevels?: () => LiveAudioLevelSnapshot;
  onTogglePlay: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onSeek: (time: number) => void;
  onToggleSafeMargins: () => void;
  onToggleScopes: () => void;
  onSplitAtPlayhead: () => void;
  onSelectClip: (clipId: string) => void;
  onOpenTextEditor?: (clipId: string) => void;
  onOpenEmojiEditor?: (clipId: string) => void;
  onUpdateClip?: (clipId: string, updater: (prev: TimelineClip) => TimelineClip) => void;
  onTransformSelectedClip: (
    clipId: string,
    patch: { x?: number; y?: number; scale?: number; rotation?: number }
  ) => void;
  onCommitClipHistory?: (preDragClips: TimelineClip[]) => void;
  onPickChromaColor: (hex: string) => void;
  onCancelEyedropper: () => void;
  previewLutOverride?: { clipId: string; lutId: string } | null;
  previewTransitionOverride?: { clipId: string; type: TransitionType; progress: number } | null;
  onApplyLut?: (lutId: string) => void;
  onPreviewLutHover?: (lutId: string | null) => void;
  onApplyVfx?: (key: keyof VfxConfig, intensity: number) => void;
  onResetColorGrade?: () => void;
  preferProxy?: boolean;
  showWatermark?: boolean;
  watermarkUnlocked?: boolean;
  watermarkSettings?: WatermarkSettings;
  onRequestWatermarkAction?: () => void;
  onOpenWatermarkSettings?: () => void;
  captureThumbnailRef?: React.MutableRefObject<(() => string | undefined) | null>;
}

const SHUTTLE_RATES = [0.5, 1, 1.5, 2] as const;

export const PreviewStage: React.FC<PreviewStageProps> = ({
  playhead,
  totalDuration,
  isPlaying,
  playbackRate,
  loopEnabled,
  aspectRatio,
  clips,
  tracks,
  groups = [],
  assets,
  cache,
  selectedClip,
  eyedropperActive,
  showSafeMargins,
  showScopes,
  previewExpanded = false,
  onTogglePreviewExpanded,
  getLiveAudioLevels,
  onTogglePlay,
  onChangePlaybackRate,
  onToggleLoop,
  onSeek,
  onToggleSafeMargins,
  onToggleScopes,
  onSplitAtPlayhead,
  onSelectClip,
  onOpenTextEditor,
  onOpenEmojiEditor,
  onTransformSelectedClip,
  onCommitClipHistory,
  onPickChromaColor,
  onCancelEyedropper,
  previewLutOverride = null,
  previewTransitionOverride = null,
  onApplyLut,
  onPreviewLutHover,
  onApplyVfx,
  onResetColorGrade,
  preferProxy = true,
  showWatermark = true,
  watermarkUnlocked = false,
  watermarkSettings,
  onRequestWatermarkAction,
  onOpenWatermarkSettings,
  captureThumbnailRef,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [renderTick, setRenderTick] = useState(0);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuides, setSnapGuides] = useState<SnapGuidesState>(EMPTY_SNAP_GUIDES);
  const [liveOptionsOpen, setLiveOptionsOpen] = useState(false);
  const [liveOptionsMode, setLiveOptionsMode] = useState<'luts' | 'vfx'>('luts');
  const [liveOptionsCategory, setLiveOptionsCategory] = useState<string>('All');
  const [viewportBox, setViewportBox] = useState<{ w: number; h: number }>({ w: 1080, h: 600 });
  const [vuLevel, setVuLevel] = useState<LiveAudioLevelSnapshot>({
    rms: 0,
    peak: 0,
    peakDb: -Infinity,
    clipping: false,
  });

  const [canvasDrag, setCanvasDrag] = useState<{
    clipId: string;
    mode: 'move' | 'resize' | 'rotate';
    startCanvasX: number;
    startCanvasY: number;
    origTransform: { x: number; y: number; scale: number; rotation: number };
    origCenterX: number;
    origCenterY: number;
    boxWidth: number;
    boxHeight: number;
    preDragClips: TimelineClip[];
    didMutate: boolean;
  } | null>(null);

  const pinchGestureRef = useRef<{
    clipId: string;
    startDistPx: number;
    startMidCanvasX: number;
    startMidCanvasY: number;
    origTransform: { x: number; y: number; scale: number; rotation: number };
    baseBoxWidth: number;
    baseBoxHeight: number;
    preDragClips: TimelineClip[];
    didMutate: boolean;
  } | null>(null);
  const [isPinchingPreview, setIsPinchingPreview] = useState(false);

  const isInteracting = Boolean(canvasDrag || isPinchingPreview);
  const deviceMemoryGb =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;

  useEffect(() => {
    const el = frameBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const nextW = Math.floor(rect.width);
      const nextH = Math.floor(rect.height);
      setViewportBox((prev) =>
        Math.abs(nextW - prev.w) > 2 || Math.abs(nextH - prev.h) > 2
          ? { w: nextW, h: nextH }
          : prev
      );
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const dims = useMemo(
    () =>
      resolvePreviewRenderDimensions({
        aspectRatio,
        isInteracting,
        isPlaying,
        viewportCssWidth: viewportBox.w,
        deviceMemoryGb,
      }),
    [aspectRatio, isInteracting, isPlaying, viewportBox.w, deviceMemoryGb]
  );

  const fittedFrameSize = useMemo(() => {
    const bw = Math.max(1, viewportBox.w);
    const bh = Math.max(1, viewportBox.h);
    const targetAspect = dims.width / Math.max(1, dims.height);
    if (bw / bh > targetAspect) {
      const h = bh;
      const w = Math.floor(h * targetAspect);
      return { w, h };
    }
    const w = bw;
    const h = Math.floor(w / targetAspect);
    return { w, h };
  }, [viewportBox.w, viewportBox.h, dims.width, dims.height]);

  // Ordered bottom-to-top compositing visual clips active at current playhead
  const activeVisualClips = useMemo(() => {
    const trackIndexMap = new Map(
      tracks.map((t, idx) => [t.id, { track: t, order: tracks.length - idx }])
    );
    const hasSoloVisual = tracks.some((t) => t.type !== 'audio' && t.solo);
    return clips
      .filter((c) => {
        const info = trackIndexMap.get(c.trackId);
        if (!info || info.track.hidden || info.track.type === 'audio') return false;
        if (hasSoloVisual && !info.track.solo) return false;
        return playhead >= c.startTime && playhead <= c.startTime + c.duration;
      })
      .sort((a, b) => {
        const oa = trackIndexMap.get(a.trackId)?.order ?? 0;
        const ob = trackIndexMap.get(b.trackId)?.order ?? 0;
        return oa - ob;
      });
  }, [clips, tracks, playhead]);

  const isSelectedVisualActive =
    Boolean(selectedClip) &&
    selectedClip!.kind !== 'audio' &&
    playhead >= selectedClip!.startTime &&
    playhead <= selectedClip!.startTime + selectedClip!.duration;

  const getLiveAudioLevelsRef = useRef(getLiveAudioLevels);
  getLiveAudioLevelsRef.current = getLiveAudioLevels;

  // Real Web Audio Analyser VU telemetry (throttled cleanly to ~20Hz so UI never jitters)
  useEffect(() => {
    const readLevels = getLiveAudioLevelsRef.current;
    if (!isPlaying || !readLevels) {
      setVuLevel((prev) =>
        prev.rms === 0 && prev.peak === 0 && !prev.clipping && prev.peakDb === -Infinity
          ? prev
          : { rms: 0, peak: 0, peakDb: -Infinity, clipping: false }
      );
      return;
    }
    let raf = 0;
    let lastEmit = 0;
    const poll = (now: number) => {
      const fn = getLiveAudioLevelsRef.current;
      if (fn && shouldEmitThrottledFrame(lastEmit, now, 50)) {
        lastEmit = now;
        setVuLevel(fn());
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const lastPrewarmAtRef = useRef<number>(0);
  const playbackFrameCounterRef = useRef<number>(0);
  const latestCompositeArgsRef = useRef({
    playhead,
    playbackRate,
    clips,
    tracks,
    groups,
    assets,
    cache,
    isPlaying,
    showSafeMargins,
    showScopes,
    selectedClipId: selectedClip?.id ?? null,
    isSelectedVisualActive,
    eyedropperActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
    showWatermark,
    watermarkSettings,
    width: dims.width,
    height: dims.height,
  });
  latestCompositeArgsRef.current = {
    playhead,
    playbackRate,
    clips,
    tracks,
    groups,
    assets,
    cache,
    isPlaying,
    showSafeMargins,
    showScopes,
    selectedClipId: selectedClip?.id ?? null,
    isSelectedVisualActive,
    eyedropperActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
    showWatermark,
    watermarkSettings,
    width: dims.width,
    height: dims.height,
  };

  // Ahead-of-time multi-track frame decoder prewarm (throttled cleanly to 420ms during playback, immediate on seek/scrub)
  useEffect(() => {
    const now = performance.now();
    if (isPlaying && now - lastPrewarmAtRef.current < 420) {
      return;
    }
    lastPrewarmAtRef.current = now;
    const targets = planAheadOfTimeDecodeTargets({
      playhead,
      lookaheadSec: 1.75,
      playbackRate,
      clips,
      tracks,
      assets,
      preferProxy,
    });
    if (targets.length > 0) {
      cache.prewarmUpcomingMedia(targets, () => setRenderTick((n) => n + 1));
    }
  }, [playhead, playbackRate, isPlaying, clips, tracks, assets, preferProxy, cache]);

  // Video-frame synchronized composite refresh during active playback (avoids duplicate rAF redraws while keeping video frames crisp)
  useEffect(() => {
    if (!isPlaying) return;
    let cancelled = false;
    type VideoWithVfc = HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };
    const vfcHandles = new Map<VideoWithVfc, number>();

    const drawLatestFrame = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const args = latestCompositeArgsRef.current;
      const ctx = canvas.getContext('2d', {
        willReadFrequently: args.showScopes || args.eyedropperActive,
      });
      if (!ctx) return;

      playbackFrameCounterRef.current += 1;
      const shouldSampleScopes = args.showScopes && playbackFrameCounterRef.current % 4 === 0;

      const hist = renderCompositeFrame({
        ctx,
        width: args.width,
        height: args.height,
        playhead: args.playhead,
        clips: args.clips,
        tracks: args.tracks,
        groups: args.groups,
        assets: args.assets,
        cache: args.cache,
        isPlaying: true,
        showSafeMargins: args.showSafeMargins,
        computeHistogram: shouldSampleScopes,
        selectedClipId: args.selectedClipId,
        showSelectionBox: false,
        snapGuides: args.snapGuides,
        previewLutOverride: args.previewLutOverride,
        previewTransitionOverride: args.previewTransitionOverride,
        preferProxy: args.preferProxy,
        showWatermark: args.showWatermark,
        watermarkSettings: args.watermarkSettings,
      });

      if (shouldSampleScopes && hist) {
        setHistogram(hist);
      }
    };

    for (const rawVid of cache.getActiveVideoElements()) {
      const vid = rawVid as VideoWithVfc;
      if (typeof vid.requestVideoFrameCallback === 'function') {
        const onVideoFrame = () => {
          if (cancelled) return;
          drawLatestFrame();
          if (!cancelled && typeof vid.requestVideoFrameCallback === 'function') {
            vfcHandles.set(vid, vid.requestVideoFrameCallback(onVideoFrame));
          }
        };
        vfcHandles.set(vid, vid.requestVideoFrameCallback(onVideoFrame));
      }
    }

    return () => {
      cancelled = true;
      for (const [vid, handle] of vfcHandles.entries()) {
        vid.cancelVideoFrameCallback?.(handle);
      }
      vfcHandles.clear();
    };
  }, [isPlaying, cache]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: showScopes || eyedropperActive });
    if (!ctx) return;

    const shouldSampleScopes = showScopes && (!isPlaying || playbackFrameCounterRef.current % 4 === 0);
    const hist = renderCompositeFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      playhead,
      clips,
      tracks,
      groups,
      assets,
      cache,
      isPlaying,
      showSafeMargins,
      computeHistogram: shouldSampleScopes,
      selectedClipId: selectedClip?.id ?? null,
      showSelectionBox: !isPlaying && !eyedropperActive && isSelectedVisualActive,
      snapGuides,
      previewLutOverride,
      previewTransitionOverride,
      preferProxy,
      showWatermark,
      watermarkSettings,
      onAssetLoad: isPlaying ? undefined : () => setRenderTick((n) => n + 1),
    });

    if (shouldSampleScopes && hist) {
      setHistogram(hist);
    }
  }, [
    playhead,
    clips,
    tracks,
    groups,
    assets,
    cache,
    isPlaying,
    showSafeMargins,
    showScopes,
    selectedClip?.id,
    isSelectedVisualActive,
    eyedropperActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
    showWatermark,
    watermarkSettings,
    dims.width,
    dims.height,
    renderTick,
  ]);

  useEffect(() => {
    if (!captureThumbnailRef) return;
    captureThumbnailRef.current = () => {
      if (typeof document === 'undefined' || clips.length === 0) {
        return undefined;
      }
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = dims.width;
      tempCanvas.height = dims.height;
      const tempCtx = tempCanvas.getContext('2d');
      if (tempCtx) {
        try {
          renderCompositeFrame({
            ctx: tempCtx,
            width: dims.width,
            height: dims.height,
            playhead,
            clips,
            tracks,
            groups,
            assets,
            cache,
            isPlaying: false,
            showSafeMargins: false,
            computeHistogram: false,
            showSelectionBox: false,
            previewLutOverride,
            previewTransitionOverride,
            preferProxy: false,
            showWatermark,
            watermarkSettings,
          });
          const captured = captureCanvasThumbnailDataUrl(tempCanvas, 320, 0.74);
          if (captured) return captured;
        } catch {
          // Fall back to live canvas capture below
        }
      }
      return captureCanvasThumbnailDataUrl(canvasRef.current, 320, 0.74);
    };
    return () => {
      captureThumbnailRef.current = null;
    };
  }, [
    captureThumbnailRef,
    dims.width,
    dims.height,
    playhead,
    clips,
    tracks,
    groups,
    assets,
    cache,
    previewLutOverride,
    previewTransitionOverride,
    showWatermark,
    watermarkSettings,
  ]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { px: 0, py: 0 };
    return screenPointToCanvasPoint(
      clientX,
      clientY,
      canvas.getBoundingClientRect(),
      dims.width,
      dims.height
    );
  };

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const handleSnapshotFrame = () => {
    const snapDims = resolvePreviewRenderDimensions({
      aspectRatio,
      isInteracting: false,
      isPlaying: false,
      config: { fullLongEdge: 1280 },
    });
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = snapDims.width;
    snapCanvas.height = snapDims.height;
    const snapCtx = snapCanvas.getContext('2d');
    if (!snapCtx) return;

    renderCompositeFrame({
      ctx: snapCtx,
      width: snapDims.width,
      height: snapDims.height,
      playhead,
      clips,
      tracks,
      groups,
      assets,
      cache,
      isPlaying: false,
      preferProxy: false,
      showWatermark,
      watermarkSettings,
      showSafeMargins: false,
      computeHistogram: false,
      showSelectionBox: false,
    });

    snapCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rorn_frame_${Math.round(playhead * 1000)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchGestureRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { px, py } = toCanvasCoords(e.clientX, e.clientY);

    if (eyedropperActive) {
      const cx = clamp(Math.floor(px), 0, dims.width - 1);
      const cy = clamp(Math.floor(py), 0, dims.height - 1);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        try {
          const sample = ctx.getImageData(cx, cy, 1, 1).data;
          onPickChromaColor(rgbToHex(sample[0], sample[1], sample[2]));
        } catch {
          onCancelEyedropper();
        }
      }
      return;
    }

    if (isPlaying) return;

    const hit = hitTestPreviewPoint({
      px,
      py,
      width: dims.width,
      height: dims.height,
      playhead,
      activeClipsBottomToTop: activeVisualClips,
      selectedClipId: selectedClip?.id ?? null,
      handleRadius: e.pointerType === 'touch' ? 30 : 24,
      tracks,
      groups,
    });

    const targetClip = hit
      ? clips.find((c) => c.id === hit.clipId) ?? selectedClip
      : selectedClip && isSelectedVisualActive
      ? selectedClip
      : null;

    if (!targetClip) return;

    if (targetClip.id !== selectedClip?.id) {
      onSelectClip(targetClip.id);
    }

    const mode: 'move' | 'resize' | 'rotate' = hit ? hit.type : 'move';
    const localT = clamp(playhead - targetClip.startTime, 0, targetClip.duration);
    const box = getClipCanvasBox(
      targetClip,
      localT,
      dims.width,
      dims.height,
      tracks,
      groups,
      playhead
    );
    const tf = evaluateClipEffectiveTransform(
      targetClip,
      localT,
      playhead,
      tracks,
      groups
    );

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active pointerId
    }
    setCanvasDrag({
      clipId: targetClip.id,
      mode,
      startCanvasX: px,
      startCanvasY: py,
      origTransform: {
        x: tf.x,
        y: tf.y,
        scale: tf.scale,
        rotation: tf.rotation,
      },
      origCenterX: box.cx,
      origCenterY: box.cy,
      boxWidth: box.boxW,
      boxHeight: box.boxH,
      preDragClips: clips,
      didMutate: false,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchGestureRef.current || !canvasDrag || !canvasRef.current) return;
    const { px, py } = toCanvasCoords(e.clientX, e.clientY);
    const update = computeGizmoDragUpdate({
      mode: canvasDrag.mode,
      origTransform: canvasDrag.origTransform,
      origCenterX: canvasDrag.origCenterX,
      origCenterY: canvasDrag.origCenterY,
      startCanvasX: canvasDrag.startCanvasX,
      startCanvasY: canvasDrag.startCanvasY,
      currCanvasX: px,
      currCanvasY: py,
      width: dims.width,
      height: dims.height,
      boxWidth: canvasDrag.boxWidth,
      boxHeight: canvasDrag.boxHeight,
      snapToCenter: snapEnabled,
    });
    setSnapGuides({
      x: update.snapX,
      y: update.snapY,
      leftEdge: update.snapLeftEdge,
      rightEdge: update.snapRightEdge,
      topEdge: update.snapTopEdge,
      bottomEdge: update.snapBottomEdge,
    });
    setCanvasDrag((prev) => (prev ? { ...prev, didMutate: true } : null));
    onTransformSelectedClip(canvasDrag.clipId, update.patch);
  };

  const handleCanvasPointerUp = () => {
    if (canvasDrag?.didMutate && onCommitClipHistory) {
      onCommitClipHistory(canvasDrag.preDragClips);
    }
    setCanvasDrag(null);
    setSnapGuides(EMPTY_SNAP_GUIDES);
  };

  // Multi-touch 2-finger pinch-to-scale & midpoint pan directly on the preview canvas
  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (isPlaying || eyedropperActive || e.touches.length < 2) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const p1 = screenPointToCanvasPoint(
      e.touches[0].clientX,
      e.touches[0].clientY,
      rect,
      dims.width,
      dims.height
    );
    const p2 = screenPointToCanvasPoint(
      e.touches[1].clientX,
      e.touches[1].clientY,
      rect,
      dims.width,
      dims.height
    );
    const midX = (p1.px + p2.px) / 2;
    const midY = (p1.py + p2.py) / 2;

    const hit = hitTestPreviewPoint({
      px: midX,
      py: midY,
      width: dims.width,
      height: dims.height,
      playhead,
      activeClipsBottomToTop: activeVisualClips,
      selectedClipId: selectedClip?.id ?? null,
      handleRadius: 28,
      tracks,
      groups,
    });
    const targetClip = hit
      ? clips.find((c) => c.id === hit.clipId) ?? selectedClip
      : selectedClip && isSelectedVisualActive
      ? selectedClip
      : activeVisualClips[activeVisualClips.length - 1] ?? null;
    if (!targetClip) return;

    if (targetClip.id !== selectedClip?.id) {
      onSelectClip(targetClip.id);
    }
    const localT = clamp(playhead - targetClip.startTime, 0, targetClip.duration);
    const box = getClipCanvasBox(
      targetClip,
      localT,
      dims.width,
      dims.height,
      tracks,
      groups,
      playhead
    );
    const tf = evaluateClipEffectiveTransform(targetClip, localT, playhead, tracks, groups);

    setCanvasDrag(null);
    setIsPinchingPreview(true);
    pinchGestureRef.current = {
      clipId: targetClip.id,
      startDistPx: Math.hypot(p2.px - p1.px, p2.py - p1.py),
      startMidCanvasX: midX,
      startMidCanvasY: midY,
      origTransform: {
        x: tf.x,
        y: tf.y,
        scale: tf.scale,
        rotation: tf.rotation,
      },
      baseBoxWidth: box.boxW,
      baseBoxHeight: box.boxH,
      preDragClips: clips,
      didMutate: false,
    };
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const pinch = pinchGestureRef.current;
    if (!pinch || e.touches.length < 2 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const p1 = screenPointToCanvasPoint(
      e.touches[0].clientX,
      e.touches[0].clientY,
      rect,
      dims.width,
      dims.height
    );
    const p2 = screenPointToCanvasPoint(
      e.touches[1].clientX,
      e.touches[1].clientY,
      rect,
      dims.width,
      dims.height
    );
    const currMidX = (p1.px + p2.px) / 2;
    const currMidY = (p1.py + p2.py) / 2;
    const currDist = Math.hypot(p2.px - p1.px, p2.py - p1.py);

    const out = computePinchTransformUpdate({
      origTransform: pinch.origTransform,
      startDistPx: pinch.startDistPx,
      currDistPx: currDist,
      startMidCanvasX: pinch.startMidCanvasX,
      startMidCanvasY: pinch.startMidCanvasY,
      currMidCanvasX: currMidX,
      currMidCanvasY: currMidY,
      width: dims.width,
      height: dims.height,
      baseBoxWidth: pinch.baseBoxWidth,
      baseBoxHeight: pinch.baseBoxHeight,
      snapEnabled,
    });
    pinch.didMutate = true;
    setSnapGuides({
      x: out.snapX,
      y: out.snapY,
      leftEdge: out.snapLeftEdge,
      rightEdge: out.snapRightEdge,
      topEdge: out.snapTopEdge,
      bottomEdge: out.snapBottomEdge,
    });
    onTransformSelectedClip(pinch.clipId, out.patch);
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const pinch = pinchGestureRef.current;
    if (!pinch) return;
    if (e.touches.length < 2) {
      if (pinch.didMutate && onCommitClipHistory) {
        onCommitClipHistory(pinch.preDragClips);
      }
      pinchGestureRef.current = null;
      setIsPinchingPreview(false);
      setSnapGuides(EMPTY_SNAP_GUIDES);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPlaying || eyedropperActive) return;
    const { px, py } = toCanvasCoords(e.clientX, e.clientY);
    const hit = hitTestPreviewPoint({
      px,
      py,
      width: dims.width,
      height: dims.height,
      playhead,
      activeClipsBottomToTop: activeVisualClips,
      selectedClipId: selectedClip?.id ?? null,
      tracks,
      groups,
    });
    if (!hit) return;
    const target = clips.find((c) => c.id === hit.clipId);
    if (target?.kind === 'text' && onOpenTextEditor) {
      onSelectClip(target.id);
      onOpenTextEditor(target.id);
    } else if (target?.kind === 'emoji' && onOpenEmojiEditor) {
      onSelectClip(target.id);
      onOpenEmojiEditor(target.id);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (isPlaying || !selectedClip || !isSelectedVisualActive) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.05 : -0.05;
    onTransformSelectedClip(selectedClip.id, {
      scale: Number(clamp(selectedClip.transform.scale + step, 0.2, 3.0).toFixed(2)),
    });
  };

  const cyclePlaybackRate = () => {
    const idx = SHUTTLE_RATES.indexOf(playbackRate as (typeof SHUTTLE_RATES)[number]);
    const next = SHUTTLE_RATES[(idx + 1) % SHUTTLE_RATES.length];
    onChangePlaybackRate(next);
  };

  const vuPct = Math.min(100, Math.round(vuLevel.peak * 100));

  return (
    <section
      ref={stageRef}
      data-testid="preview-stage"
      data-preview-expanded={previewExpanded ? 'true' : 'false'}
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#000000] relative"
      aria-label="Video Preview Stage"
    >
      {/* Pure-Black Maximized Canvas Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 min-h-0 flex items-center justify-center p-0.5 sm:p-1.5 relative overflow-hidden bg-[#000000]"
      >
        <div
          ref={frameBoxRef}
          className="relative max-w-full max-h-full w-full h-full flex items-center justify-center overflow-hidden bg-[#000000]"
        >
          <div
            className="relative flex items-center justify-center rounded-md overflow-hidden border border-[#00F3FF]/35 bg-[#000000] shadow-[0_0_28px_rgba(0,243,255,0.08)]"
            style={{
              width: `${fittedFrameSize.w}px`,
              height: `${fittedFrameSize.h}px`,
            }}
          >
            <canvas
              ref={canvasRef}
              width={dims.width}
              height={dims.height}
              data-testid="preview-canvas"
              data-scale-tier={dims.scaleTier}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              onTouchStart={handleCanvasTouchStart}
              onTouchMove={handleCanvasTouchMove}
              onTouchEnd={handleCanvasTouchEnd}
              onTouchCancel={handleCanvasTouchEnd}
              onDoubleClick={handleCanvasDoubleClick}
              onWheel={handleCanvasWheel}
              className={`w-full h-full object-contain block touch-none ${
                eyedropperActive
                  ? 'cursor-crosshair'
                  : !isPlaying && activeVisualClips.length > 0
                  ? 'cursor-move'
                  : ''
              }`}
            />

            {eyedropperActive && (
              <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-2 rounded-lg bg-[#000000]/95 border border-[#00FFFF]/65 px-2.5 py-1 text-[11px] font-medium text-[#00FFFF] shadow-lg">
                <Pipette className="w-3.5 h-3.5 text-[#00FFFF]" />
                <span>Tap video frame to pick Chroma Key color</span>
                <button
                  type="button"
                  onClick={onCancelEyedropper}
                  className="text-zinc-300 hover:text-white ml-1 font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}

            {showScopes && (
              <div
                className={`absolute ${
                  showWatermark && (watermarkSettings?.corner ?? 'top-right') === 'top-right'
                    ? 'top-14 right-2.5'
                    : 'top-2.5 right-2.5'
                } z-20 pointer-events-auto`}
              >
                <HistogramScope data={histogram} />
              </div>
            )}

            {/* Transparent Live-Preview Options Overlay for Fast Preset Comparison */}
            {liveOptionsOpen && (
              <div
                data-testid="live-options-overlay"
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute inset-x-1.5 bottom-1.5 z-30 rounded-xl border border-[#00F3FF]/40 bg-[#000000]/42 backdrop-blur-[3px] px-2.5 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.65)] pointer-events-auto"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/12">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      data-testid="live-options-tab-luts"
                      onClick={() => setLiveOptionsMode('luts')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap transition-colors ${
                        liveOptionsMode === 'luts'
                          ? 'bg-[#00FFFF]/20 text-[#00FFFF] border-[#00FFFF]'
                          : 'bg-black/35 text-zinc-200 border-white/15 hover:border-[#00F3FF]/50'
                      }`}
                    >
                      Filters ({LUT_PRESETS.length})
                    </button>
                    <button
                      type="button"
                      data-testid="live-options-tab-vfx"
                      onClick={() => setLiveOptionsMode('vfx')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap transition-colors ${
                        liveOptionsMode === 'vfx'
                          ? 'bg-[#00FFFF]/20 text-[#00FFFF] border-[#00FFFF]'
                          : 'bg-black/35 text-zinc-200 border-white/15 hover:border-[#00F3FF]/50'
                      }`}
                    >
                      Live VFX
                    </button>
                    {liveOptionsMode === 'luts' &&
                      ['All', 'Cinema', 'Film', 'Cyberpunk', 'Moody', 'Mono'].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setLiveOptionsCategory(cat)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                            liveOptionsCategory === cat
                              ? 'bg-[#00F3FF]/25 text-[#00FFFF] border border-[#00F3FF]/60'
                              : 'text-zinc-300 hover:bg-white/10 border border-transparent'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onResetColorGrade && selectedClip && selectedClip.kind !== 'audio' && (
                      <button
                        type="button"
                        data-testid="live-options-reset-btn"
                        onClick={onResetColorGrade}
                        className="px-2 py-0.5 rounded bg-black/45 border border-white/15 hover:border-[#00FFFF]/60 text-[9.5px] font-medium text-zinc-200 flex items-center gap-1"
                      >
                        <RotateCcw className="w-2.5 h-2.5 text-[#00FFFF]" />
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="live-options-close-btn"
                      onClick={() => {
                        onPreviewLutHover?.(null);
                        setLiveOptionsOpen(false);
                      }}
                      aria-label="Close Live Presets Overlay"
                      className="w-6 h-6 rounded-md bg-black/45 border border-white/15 hover:border-[#00FFFF]/60 text-zinc-200 flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {liveOptionsMode === 'luts' ? (
                  <div className="pt-1.5 flex items-stretch gap-1.5 overflow-x-auto no-scrollbar">
                    {LUT_PRESETS.filter(
                      (lut) =>
                        liveOptionsCategory === 'All' || lut.category === liveOptionsCategory
                    ).map((lut) => {
                      const active = (selectedClip?.colorGrade.lutId ?? 'none') === lut.id;
                      const cssFilter = buildCanvasFilterString({
                        ...DEFAULT_COLOR_GRADE,
                        lutId: lut.id,
                      });
                      return (
                        <button
                          key={lut.id}
                          type="button"
                          data-testid={`live-lut-card-${lut.id}`}
                          disabled={!selectedClip || selectedClip.kind === 'audio'}
                          onMouseEnter={() => onPreviewLutHover?.(lut.id)}
                          onMouseLeave={() => onPreviewLutHover?.(null)}
                          onClick={() => onApplyLut?.(lut.id)}
                          className={`shrink-0 w-[92px] rounded-lg border p-1 text-left transition-all bg-[#000000]/45 disabled:opacity-40 ${
                            active
                              ? 'border-[#00FFFF] bg-[#00FFFF]/15 shadow-[0_0_12px_rgba(0,255,255,0.35)]'
                              : 'border-white/15 hover:border-[#00F3FF]/60 hover:bg-white/10'
                          }`}
                        >
                          <div
                            style={{ background: lut.previewGradient, filter: cssFilter }}
                            className="w-full h-7 rounded border border-white/15 relative overflow-hidden"
                          >
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/65 text-[8px] font-mono-tabular text-zinc-100">
                              {lut.category}
                            </span>
                          </div>
                          <div
                            className={`mt-1 text-[10px] font-semibold truncate ${
                              active ? 'text-[#00FFFF]' : 'text-zinc-100'
                            }`}
                          >
                            {lut.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="pt-1.5 flex items-stretch gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { key: 'bloom', label: 'Anamorphic Bloom', level: 55 },
                        { key: 'prism', label: 'Chromatic Prism', level: 48 },
                        { key: 'filmBurn', label: '35mm Film Burn', level: 55 },
                        { key: 'vhsScanlines', label: 'VHS Scanlines', level: 52 },
                        { key: 'glitch', label: 'Digital Glitch', level: 42 },
                        { key: 'cinemaBars', label: '2.39:1 Cinema Bars', level: 100 },
                        { key: 'nightVision', label: 'Night Vision', level: 65 },
                        { key: 'duotone', label: 'Cyan Duotone', level: 68 },
                      ] as Array<{ key: keyof VfxConfig; label: string; level: number }>
                    ).map((fx) => {
                      const currVal = selectedClip?.vfx?.[fx.key] ?? DEFAULT_VFX[fx.key] ?? 0;
                      const isOn = Number(currVal) > 1;
                      return (
                        <button
                          key={fx.key}
                          type="button"
                          data-testid={`live-vfx-card-${fx.key}`}
                          disabled={!selectedClip || selectedClip.kind === 'audio'}
                          onClick={() => onApplyVfx?.(fx.key, isOn ? 0 : fx.level)}
                          className={`shrink-0 min-w-[104px] rounded-lg border px-2 py-1.5 text-left transition-all bg-[#000000]/45 disabled:opacity-40 ${
                            isOn
                              ? 'border-[#00FFFF] bg-[#00FFFF]/15 shadow-[0_0_12px_rgba(0,255,255,0.3)]'
                              : 'border-white/15 hover:border-[#00F3FF]/60 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <Wand2 className={`w-3 h-3 ${isOn ? 'text-[#00FFFF]' : 'text-zinc-300'}`} />
                            <span className="text-[9px] font-mono-tabular text-zinc-300">
                              {isOn ? `${Math.round(Number(currVal))}%` : 'OFF'}
                            </span>
                          </div>
                          <div
                            className={`mt-1 text-[10px] font-semibold truncate ${
                              isOn ? 'text-[#00FFFF]' : 'text-zinc-100'
                            }`}
                          >
                            {fx.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Neon Cyan/Blue Quick Transform & Snap Bar (docked cleanly below frame) */}
      {!isPlaying && !eyedropperActive && selectedClip && isSelectedVisualActive && (
        <div
          data-testid="preview-quick-transform"
          className="shrink-0 border-t border-[#00F3FF]/15 bg-[#000000] px-2.5 py-1 [@media(max-height:500px)]:py-0.5 flex items-center justify-start sm:justify-center gap-1.5 text-[10px] font-mono-tabular text-zinc-200 overflow-x-auto no-scrollbar"
        >
          <span
            data-testid="preview-transform-telemetry"
            className="text-[#00FFFF] font-semibold whitespace-nowrap pr-2 border-r border-white/15"
          >
            {Math.round(selectedClip.transform.scale * 100)}% · X
            {Math.round(selectedClip.transform.x * 100)} Y
            {Math.round(selectedClip.transform.y * 100)} · {selectedClip.transform.rotation}°
          </span>
          <button
            type="button"
            data-testid="preview-snap-toggle"
            onClick={() => setSnapEnabled((s) => !s)}
            aria-pressed={snapEnabled}
            title="Toggle Center & Edge Alignment Snapping"
            className={`px-2 py-0.5 rounded flex items-center gap-1 whitespace-nowrap transition-colors ${
              snapEnabled
                ? 'bg-[#00FFFF]/15 text-[#00FFFF] border border-[#00FFFF]/45'
                : 'bg-white/5 text-zinc-400 hover:bg-white/10'
            }`}
          >
            <Magnet className="w-2.5 h-2.5" /> Snap
          </button>
          <button
            type="button"
            onClick={() =>
              onTransformSelectedClip(selectedClip.id, { x: 0, y: 0, scale: 1, rotation: 0 })
            }
            title="Fit 100% Center"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Maximize2 className="w-2.5 h-2.5 text-[#00F3FF]" /> Fit
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { scale: 0.5 })}
            title="50% PiP Size"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Minimize2 className="w-2.5 h-2.5 text-[#00FFFF]" /> 50%
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { x: 0, y: 0 })}
            title="Snap to Center"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Crosshair className="w-2.5 h-2.5 text-[#00F3FF]" /> Center
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { rotation: 0 })}
            title="Reset Rotation"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-2.5 h-2.5 text-[#00FFFF]" /> 0°
          </button>
        </div>
      )}

      {/* Pure-Black Transport & Timecode Bar */}
      <div className="shrink-0 border-t border-white/10 bg-[#05070B] px-2.5 sm:px-3 py-1 [@media(max-height:500px)]:py-0.5 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
        {/* Timecode readout + real live VU meter */}
        <div className="flex items-center gap-2 text-xs font-mono-tabular shrink-0">
          <div className="flex items-center gap-1.5">
            <span
              data-testid="smpte-playhead"
              className="text-[#00FFFF] font-semibold tracking-tight whitespace-nowrap"
            >
              {formatTimecode(playhead, 30)}
            </span>
            <span className="text-zinc-600 hidden sm:inline">/</span>
            <span className="text-zinc-400 hidden sm:inline whitespace-nowrap">
              {formatTimecode(totalDuration, 30)}
            </span>
          </div>

          <div
            data-testid="master-audio-vu"
            title="Live Master Audio Peak Meter"
            className="hidden md:flex items-center gap-1.5 pl-2 border-l border-white/10"
          >
            <div className="w-14 h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                style={{ width: `${vuPct}%` }}
                className={`h-full transition-[width] duration-75 ${
                  vuLevel.clipping
                    ? 'bg-rose-500'
                    : vuPct > 75
                    ? 'bg-[#00FFFF]'
                    : 'bg-[#00F3FF]'
                }`}
              />
            </div>
            <span className="text-[10px] text-zinc-400 w-9">
              {Number.isFinite(vuLevel.peakDb) ? `${vuLevel.peakDb}dB` : '-∞'}
            </span>
          </div>
        </div>

        {/* Center Transport Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Jump to Start"
            title="Jump to Start"
            className="min-h-[36px] min-w-[34px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, playhead - 1 / 30))}
            aria-label="Previous Frame"
            title="Previous Frame"
            className="hidden sm:flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="min-h-[36px] min-w-[42px] sm:min-h-[34px] sm:min-w-[44px] flex items-center justify-center rounded-lg bg-[#00FFFF] text-black hover:bg-[#00F3FF] active:scale-[0.97] transition-all shadow-[0_0_14px_rgba(0,255,255,0.35)]"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDuration, playhead + 1 / 30))}
            aria-label="Next Frame"
            title="Next Frame"
            className="hidden sm:flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={cyclePlaybackRate}
            aria-label="Playback Speed Shuttle"
            title="Cycle Playback Speed (0.5x / 1x / 1.5x / 2x)"
            className={`min-h-[32px] px-2 flex items-center justify-center rounded-lg text-[11px] font-mono-tabular font-semibold whitespace-nowrap transition-colors ${
              playbackRate !== 1
                ? 'bg-[#00F3FF]/20 text-[#00FFFF] border border-[#00F3FF]/45'
                : 'text-zinc-300 hover:bg-white/10 border border-white/10'
            }`}
          >
            {playbackRate}x
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            aria-label="Toggle Loop Playback"
            aria-pressed={loopEnabled}
            title="Loop Playback"
            className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg transition-colors ${
              loopEnabled
                ? 'bg-[#00FFFF]/20 text-[#00FFFF]'
                : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Stage Toggles */}
        <div className="flex items-center gap-1 shrink-0">
          {onRequestWatermarkAction && (
            <button
              type="button"
              data-testid="preview-watermark-btn"
              onClick={onRequestWatermarkAction}
              aria-label={
                showWatermark
                  ? watermarkUnlocked
                    ? 'Hide RORN STUDIO Logo'
                    : 'Watch Video Ad to Remove RORN STUDIO Logo'
                  : 'Show RORN STUDIO Logo'
              }
              title={
                showWatermark
                  ? watermarkUnlocked
                    ? 'RORN STUDIO Logo ON (Click to hide)'
                    : 'Watch Video Ad to Remove RORN STUDIO Logo'
                  : 'RORN STUDIO Logo Removed (Click to restore)'
              }
              className={`min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                !showWatermark
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                  : 'bg-[#00FFFF]/10 text-[#00FFFF] border border-[#00FFFF]/30 hover:bg-[#00FFFF]/20'
              }`}
            >
              {!showWatermark ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Crown className="w-3.5 h-3.5 text-[#00FFFF] shrink-0" />
              )}
              <span className="hidden md:inline">
                {!showWatermark ? 'Logo Off' : watermarkUnlocked ? 'Hide Logo' : 'Remove Logo'}
              </span>
            </button>
          )}
          {onOpenWatermarkSettings && (
            <button
              type="button"
              data-testid="preview-watermark-settings-btn"
              onClick={onOpenWatermarkSettings}
              aria-label="Watermark Corner & Opacity Settings"
              title="Customize Watermark Corner, Opacity & Custom Logo"
              className="min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg text-[#00F3FF] hover:bg-white/10 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            aria-label="Split Clip at Playhead"
            title="Split Clip at Playhead (S)"
            className="min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <Scissors className="w-4 h-4 text-[#00FFFF]" />
            <span className="hidden md:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={handleSnapshotFrame}
            aria-label="Capture Frame PNG"
            title="Capture Graded Frame as PNG"
            className="hidden sm:flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleSafeMargins}
            aria-label="Toggle Safe Margins"
            aria-pressed={showSafeMargins}
            title="Broadcast Safe Margins"
            className={`min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg transition-colors ${
              showSafeMargins ? 'bg-[#00FFFF]/20 text-[#00FFFF]' : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
            }`}
          >
            <Grid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleScopes}
            aria-label="Toggle RGB Scopes"
            aria-pressed={showScopes}
            title="Live RGB Histogram"
            className={`min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg transition-colors ${
              showScopes ? 'bg-[#00F3FF]/20 text-[#00F3FF]' : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
            }`}
          >
            <Activity className="w-4 h-4" />
          </button>
          {onApplyLut && (
            <button
              type="button"
              data-testid="toggle-live-options-btn"
              onClick={() => setLiveOptionsOpen((v) => !v)}
              aria-pressed={liveOptionsOpen}
              title="Transparent Live Presets Overlay over Video"
              className={`min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                liveOptionsOpen
                  ? 'bg-[#00FFFF]/20 text-[#00FFFF] border border-[#00FFFF]/55'
                  : 'text-zinc-200 hover:bg-white/10 border border-white/10'
              }`}
            >
              <Palette className="w-3.5 h-3.5 text-[#00FFFF]" />
              <span className="hidden md:inline">Live Grid</span>
            </button>
          )}
          {onTogglePreviewExpanded && (
            <button
              type="button"
              data-testid="preview-expand-btn"
              onClick={onTogglePreviewExpanded}
              aria-label={previewExpanded ? 'Restore Standard Workspace' : 'Maximize Preview Screen'}
              aria-pressed={previewExpanded}
              title={previewExpanded ? 'Restore Side Options' : 'Maximize Preview Screen'}
              className={`min-h-[34px] min-w-[34px] sm:min-h-[32px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                previewExpanded
                  ? 'bg-[#00FFFF]/20 text-[#00FFFF] border border-[#00FFFF]/45'
                  : 'text-zinc-200 hover:bg-white/10 border border-white/10'
              }`}
            >
              {previewExpanded ? (
                <Shrink className="w-3.5 h-3.5" />
              ) : (
                <Expand className="w-3.5 h-3.5 text-[#00FFFF]" />
              )}
              <span className="hidden lg:inline">{previewExpanded ? 'Compact' : 'Large'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="Toggle Fullscreen Preview"
            title="Fullscreen"
            className="hidden sm:flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-200 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
