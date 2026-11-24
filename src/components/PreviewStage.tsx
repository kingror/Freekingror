import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Droplets,
  Grid,
  Maximize2,
  Minimize2,
  Pause,
  Pipette,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  SkipBack,
} from 'lucide-react';
import type {
  AspectRatio,
  BlurRegionConfig,
  BlurType,
  ClipGroup,
  MediaAsset,
  TimelineClip,
  TimelineTrack,
  TransitionType,
} from '../types/editor';
import { MediaElementCache, renderCompositeFrame } from '../engine/compositor';
import { planAheadOfTimeDecodeTargets } from '../engine/framePreloader';
import { rgbToHex, type HistogramData } from '../engine/colorEngine';
import {
  BLUR_TYPE_OPTIONS,
  getBlurTypeMeta,
  resolveBlurType,
} from '../engine/blurEngine';
import {
  DEFAULT_BLUR_REGION,
  clamp,
  evaluateClipEffectiveTransform,
  formatTimecode,
  getCanvasDimensions,
  resizeBlurRegionFromHandle,
  type BlurRegionDragHandle,
} from '../engine/timelineMath';
import {
  computeGizmoDragUpdate,
  getClipCanvasBox,
  hitTestPreviewPoint,
} from '../engine/previewGizmo';
import type { LiveAudioLevelSnapshot } from '../engine/audioEngine';
import { captureCanvasThumbnailDataUrl } from '../engine/projectStorage';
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
  preferProxy?: boolean;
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
  onUpdateClip,
  onTransformSelectedClip,
  onCommitClipHistory,
  onPickChromaColor,
  onCancelEyedropper,
  previewLutOverride = null,
  previewTransitionOverride = null,
  preferProxy = true,
  captureThumbnailRef,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [renderTick, setRenderTick] = useState(0);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [blurEditActive, setBlurEditActive] = useState(false);
  const [blurDrag, setBlurDrag] = useState<{
    clipId: string;
    handle: BlurRegionDragHandle;
    startClientX: number;
    startClientY: number;
    origRegion: BlurRegionConfig;
    preDragClips: TimelineClip[];
    didMutate: boolean;
  } | null>(null);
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
    preDragClips: TimelineClip[];
    didMutate: boolean;
  } | null>(null);

  const dims = getCanvasDimensions(aspectRatio, 960);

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

  // Real Web Audio Analyser VU telemetry
  useEffect(() => {
    if (!isPlaying || !getLiveAudioLevels) {
      setVuLevel({ rms: 0, peak: 0, peakDb: -Infinity, clipping: false });
      return;
    }
    let raf = 0;
    const poll = () => {
      setVuLevel(getLiveAudioLevels());
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, getLiveAudioLevels]);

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
    blurEditActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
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
    blurEditActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
    width: dims.width,
    height: dims.height,
  };

  // Ahead-of-time multi-track frame decoder prewarm (throttled during playback, immediate on seek/scrub)
  useEffect(() => {
    const now = performance.now();
    if (isPlaying && now - lastPrewarmAtRef.current < 120) {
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
        onAssetLoad: () => setRenderTick((n) => n + 1),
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
  }, [isPlaying, cache, renderTick]);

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
      showSelectionBox: !isPlaying && !eyedropperActive && !blurEditActive && isSelectedVisualActive,
      snapGuides,
      previewLutOverride,
      previewTransitionOverride,
      preferProxy,
      onAssetLoad: () => setRenderTick((n) => n + 1),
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
    blurEditActive,
    snapGuides,
    previewLutOverride,
    previewTransitionOverride,
    preferProxy,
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
  ]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { px: 0, py: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      px: ((clientX - rect.left) / Math.max(1, rect.width)) * dims.width,
      py: ((clientY - rect.top) / Math.max(1, rect.height)) * dims.height,
    };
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
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = dims.width;
    snapCanvas.height = dims.height;
    const snapCtx = snapCanvas.getContext('2d');
    if (!snapCtx) return;

    renderCompositeFrame({
      ctx: snapCtx,
      width: dims.width,
      height: dims.height,
      playhead,
      clips,
      tracks,
      groups,
      assets,
      cache,
      isPlaying: false,
      preferProxy: false,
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
      handleRadius: 24,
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

    e.currentTarget.setPointerCapture(e.pointerId);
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
      preDragClips: clips,
      didMutate: false,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasDrag || !canvasRef.current) return;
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
      snapToCenter: true,
    });
    setSnapGuides({ x: update.snapX, y: update.snapY });
    setCanvasDrag((prev) => (prev ? { ...prev, didMutate: true } : null));
    onTransformSelectedClip(canvasDrag.clipId, update.patch);
  };

  const handleCanvasPointerUp = () => {
    if (canvasDrag?.didMutate && onCommitClipHistory) {
      onCommitClipHistory(canvasDrag.preDragClips);
    }
    setCanvasDrag(null);
    setSnapGuides({ x: false, y: false });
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

  const blurTargetClip = useMemo(() => {
    if (selectedClip && selectedClip.kind !== 'audio') return selectedClip;
    return activeVisualClips[activeVisualClips.length - 1] ?? null;
  }, [selectedClip, activeVisualClips]);

  const activeBlurRegion: BlurRegionConfig | null = blurTargetClip?.blurRegion?.enabled
    ? blurTargetClip.blurRegion
    : null;

  const handleToggleBlurTool = () => {
    if (!blurTargetClip || !onUpdateClip) return;
    if (blurTargetClip.id !== selectedClip?.id) {
      onSelectClip(blurTargetClip.id);
    }
    const currentlyEnabled = Boolean(blurTargetClip.blurRegion?.enabled);
    if (!currentlyEnabled) {
      onUpdateClip(blurTargetClip.id, (prev) => ({
        ...prev,
        blurRegion: prev.blurRegion
          ? { ...prev.blurRegion, enabled: true }
          : { ...DEFAULT_BLUR_REGION, enabled: true },
      }));
      setBlurEditActive(true);
    } else {
      setBlurEditActive((v) => !v);
    }
  };

  const startBlurOverlayDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: BlurRegionDragHandle
  ) => {
    if (!blurTargetClip || !activeBlurRegion || isPlaying) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setBlurDrag({
      clipId: blurTargetClip.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origRegion: activeBlurRegion,
      preDragClips: clips,
      didMutate: false,
    });
  };

  const moveBlurOverlayDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!blurDrag || !frameBoxRef.current || !onUpdateClip) return;
    e.stopPropagation();
    const rect = frameBoxRef.current.getBoundingClientRect();
    const dxNorm = (e.clientX - blurDrag.startClientX) / Math.max(1, rect.width);
    const dyNorm = (e.clientY - blurDrag.startClientY) / Math.max(1, rect.height);
    const nextRegion = resizeBlurRegionFromHandle(
      blurDrag.origRegion,
      blurDrag.handle,
      dxNorm,
      dyNorm
    );

    setBlurDrag((prev) => (prev ? { ...prev, didMutate: true } : null));
    onUpdateClip(blurDrag.clipId, (prev) => ({
      ...prev,
      blurRegion: nextRegion,
    }));
  };

  const endBlurOverlayDrag = () => {
    if (blurDrag?.didMutate && onCommitClipHistory) {
      onCommitClipHistory(blurDrag.preDragClips);
    }
    setBlurDrag(null);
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
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#07080B] relative"
      aria-label="Video Preview Stage"
    >
      {/* Canvas Viewport */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 relative overflow-hidden">
        <div
          ref={frameBoxRef}
          className="relative max-w-full max-h-full flex items-center justify-center rounded-lg overflow-hidden border border-white/10 bg-black shadow-2xl"
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            data-testid="preview-canvas"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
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

          {/* Selective Live Region Blur Line-Covered Selector Overlay */}
          {!isPlaying && !eyedropperActive && blurEditActive && activeBlurRegion && blurTargetClip && (
            <div
              data-testid="preview-blur-region-box"
              onPointerDown={(e) => startBlurOverlayDrag(e, 'move')}
              onPointerMove={moveBlurOverlayDrag}
              onPointerUp={endBlurOverlayDrag}
              onPointerCancel={endBlurOverlayDrag}
              style={{
                left: `${(activeBlurRegion.x - activeBlurRegion.width * 0.5) * 100}%`,
                top: `${(activeBlurRegion.y - activeBlurRegion.height * 0.5) * 100}%`,
                width: `${activeBlurRegion.width * 100}%`,
                height: `${activeBlurRegion.height * 100}%`,
                borderRadius: activeBlurRegion.shape === 'ellipse' ? '9999px' : '4px',
              }}
              className="absolute z-20 border-2 border-dashed border-cyan-400 shadow-[0_0_0_1px_rgba(0,0,0,0.65),inset_0_0_0_1px_rgba(255,255,255,0.2)] cursor-move touch-none"
            >
              {activeBlurRegion.feather > 4 && (
                <div
                  data-testid="blur-feather-guide"
                  style={{
                    inset: `${((activeBlurRegion.feather / 100) * 22).toFixed(1)}%`,
                    borderRadius: activeBlurRegion.shape === 'ellipse' ? '9999px' : '4px',
                  }}
                  className="absolute border border-dashed border-cyan-200/65 pointer-events-none"
                />
              )}
              <span
                data-testid="preview-blur-region-badge"
                className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-cyan-500 text-[9px] font-mono-tabular font-bold text-slate-950 whitespace-nowrap pointer-events-none shadow"
              >
                {getBlurTypeMeta(activeBlurRegion.blurType).shortLabel} · {activeBlurRegion.intensity}% · F{activeBlurRegion.feather}%
              </span>
              {(
                [
                  { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                  { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                  { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                  { h: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                  { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                  { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                  { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                  { h: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                ] as { h: BlurRegionDragHandle; cls: string }[]
              ).map(({ h, cls }) => (
                <button
                  key={h}
                  type="button"
                  aria-label={`Resize blur ${h}`}
                  data-testid={`blur-handle-${h}`}
                  onPointerDown={(e) => startBlurOverlayDrag(e, h)}
                  onPointerMove={moveBlurOverlayDrag}
                  onPointerUp={endBlurOverlayDrag}
                  onPointerCancel={endBlurOverlayDrag}
                  className={`absolute w-3 h-3 rounded-sm bg-cyan-300 border border-slate-950 shadow touch-none ${cls}`}
                />
              ))}
            </div>
          )}

          {eyedropperActive && (
            <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-2 rounded-lg bg-zinc-950/90 border border-emerald-400/60 px-2.5 py-1 text-[11px] font-medium text-emerald-200 shadow-lg">
              <Pipette className="w-3.5 h-3.5 text-emerald-400" />
              <span>Tap video frame to pick Chroma Key color</span>
              <button
                type="button"
                onClick={onCancelEyedropper}
                className="text-zinc-400 hover:text-white ml-1 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}

          {showScopes && (
            <div className="absolute top-2.5 right-2.5 z-20 pointer-events-auto">
              <HistogramScope data={histogram} />
            </div>
          )}
        </div>
      </div>

      {/* Selective Blur Inline Control Strip */}
      {!isPlaying && !eyedropperActive && blurEditActive && activeBlurRegion && blurTargetClip && onUpdateClip && (
        <div
          data-testid="preview-blur-toolbar"
          className="shrink-0 border-t border-cyan-500/25 bg-[#08101C] px-2.5 py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] text-slate-200 sm:overflow-x-auto no-scrollbar"
        >
          <span className="hidden sm:flex items-center gap-1.5 font-semibold text-cyan-300 shrink-0">
            <Droplets className="w-3.5 h-3.5" /> Region Blur
          </span>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] text-slate-400">Type</span>
            <select
              data-testid="preview-blur-type-select"
              aria-label="Blur Type"
              value={resolveBlurType(activeBlurRegion.blurType)}
              onChange={(e) => {
                const blurType = e.target.value as BlurType;
                onUpdateClip(blurTargetClip.id, (prev) => ({
                  ...prev,
                  blurRegion: {
                    ...(prev.blurRegion ?? DEFAULT_BLUR_REGION),
                    enabled: true,
                    blurType,
                  },
                }));
              }}
              className="px-2 py-0.5 rounded border border-white/15 bg-slate-900/90 text-[10px] font-medium text-cyan-100 focus:outline-none focus:border-cyan-400"
            >
              {BLUR_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] text-slate-400">Strength</span>
            <input
              type="range"
              min={0}
              max={100}
              value={activeBlurRegion.intensity}
              aria-label="Blur Region Strength"
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdateClip(blurTargetClip.id, (prev) => ({
                  ...prev,
                  blurRegion: { ...(prev.blurRegion ?? DEFAULT_BLUR_REGION), enabled: true, intensity: val },
                }));
              }}
              className="w-16 sm:w-20 studio-slider"
            />
            <span className="font-mono-tabular text-[10px] text-cyan-200 w-7">
              {activeBlurRegion.intensity}%
            </span>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] text-slate-400">Feather</span>
            <input
              type="range"
              min={0}
              max={100}
              data-testid="preview-blur-feather-slider"
              value={activeBlurRegion.feather}
              aria-label="Blur Region Feather"
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdateClip(blurTargetClip.id, (prev) => ({
                  ...prev,
                  blurRegion: { ...(prev.blurRegion ?? DEFAULT_BLUR_REGION), enabled: true, feather: val },
                }));
              }}
              className="w-16 sm:w-20 studio-slider"
            />
            <span
              data-testid="preview-blur-feather-value"
              className="font-mono-tabular text-[10px] text-cyan-200 w-7"
            >
              {activeBlurRegion.feather}%
            </span>
          </label>
          <button
            type="button"
            onClick={() =>
              onUpdateClip(blurTargetClip.id, (prev) => ({
                ...prev,
                blurRegion: {
                  ...(prev.blurRegion ?? DEFAULT_BLUR_REGION),
                  enabled: true,
                  shape: activeBlurRegion.shape === 'rect' ? 'ellipse' : 'rect',
                },
              }))
            }
            className="px-2 py-0.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-[10px] font-medium shrink-0"
          >
            Shape: {activeBlurRegion.shape === 'ellipse' ? 'Oval' : 'Rect'}
          </button>
          <button
            type="button"
            onClick={() => {
              onUpdateClip(blurTargetClip.id, (prev) => ({
                ...prev,
                blurRegion: { ...(prev.blurRegion ?? DEFAULT_BLUR_REGION), enabled: false },
              }));
              setBlurEditActive(false);
            }}
            className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-semibold shrink-0"
          >
            Off
          </button>
          <button
            type="button"
            onClick={() => setBlurEditActive(false)}
            className="px-2 py-0.5 rounded bg-cyan-500 text-slate-950 font-semibold text-[10px] shrink-0"
          >
            Done
          </button>
        </div>
      )}

      {/* Compact 2026 Quick Transform & Gizmo Bar (cleanly below video frame so it never covers subtitles) */}
      {!isPlaying && !eyedropperActive && selectedClip && isSelectedVisualActive && (
        <div
          data-testid="preview-quick-transform"
          className="shrink-0 border-t border-white/5 bg-[#0A0C11] px-2.5 py-1 flex items-center justify-start sm:justify-center gap-1.5 text-[10px] font-mono-tabular text-zinc-200 overflow-x-auto no-scrollbar"
        >
          <span
            data-testid="preview-transform-telemetry"
            className="text-amber-300 font-semibold whitespace-nowrap pr-2 border-r border-white/10"
          >
            {Math.round(selectedClip.transform.scale * 100)}% · X
            {Math.round(selectedClip.transform.x * 100)} Y
            {Math.round(selectedClip.transform.y * 100)} · {selectedClip.transform.rotation}°
          </span>
          <button
            type="button"
            onClick={() =>
              onTransformSelectedClip(selectedClip.id, { x: 0, y: 0, scale: 1, rotation: 0 })
            }
            title="Fit 100% Center"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Maximize2 className="w-2.5 h-2.5 text-cyan-300" /> Fit
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { scale: 0.5 })}
            title="50% PiP Size"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Minimize2 className="w-2.5 h-2.5 text-violet-300" /> 50%
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { x: 0, y: 0 })}
            title="Snap to Center"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <Crosshair className="w-2.5 h-2.5 text-emerald-300" /> Center
          </button>
          <button
            type="button"
            onClick={() => onTransformSelectedClip(selectedClip.id, { rotation: 0 })}
            title="Reset Rotation"
            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-2.5 h-2.5 text-amber-300" /> 0°
          </button>
        </div>
      )}

      {/* Transport & Timecode Bar */}
      <div className="shrink-0 border-t border-white/10 bg-[#0D0F14] px-2.5 sm:px-3 py-1.5 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
        {/* Timecode readout + real live VU meter */}
        <div className="flex items-center gap-2 text-xs font-mono-tabular shrink-0">
          <div className="flex items-center gap-1.5">
            <span
              data-testid="smpte-playhead"
              className="text-amber-400 font-semibold tracking-tight whitespace-nowrap"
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
            <div className="w-14 h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                style={{ width: `${vuPct}%` }}
                className={`h-full transition-[width] duration-75 ${
                  vuLevel.clipping
                    ? 'bg-rose-500'
                    : vuPct > 75
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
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
            className="min-h-[38px] min-w-[36px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, playhead - 1 / 30))}
            aria-label="Previous Frame"
            title="Previous Frame"
            className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="min-h-[38px] min-w-[42px] sm:min-h-[36px] sm:min-w-[44px] flex items-center justify-center rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 active:scale-[0.97] transition-all"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDuration, playhead + 1 / 30))}
            aria-label="Next Frame"
            title="Next Frame"
            className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={cyclePlaybackRate}
            aria-label="Playback Speed Shuttle"
            title="Cycle Playback Speed (0.5x / 1x / 1.5x / 2x)"
            className={`min-h-[34px] px-2 flex items-center justify-center rounded-lg text-[11px] font-mono-tabular font-semibold whitespace-nowrap transition-colors ${
              playbackRate !== 1
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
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
            className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
              loopEnabled
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Stage Toggles */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="preview-blur-btn"
            onClick={handleToggleBlurTool}
            disabled={!blurTargetClip || !onUpdateClip}
            aria-label="Blur Screen Region"
            aria-pressed={blurEditActive || Boolean(activeBlurRegion)}
            title="Blur Part of Screen (draw & adjust outline box)"
            className={`min-h-[38px] min-w-[36px] sm:min-h-[34px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              blurEditActive
                ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/55'
                : activeBlurRegion
                ? 'bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
                : 'text-zinc-200 hover:bg-white/10'
            }`}
          >
            <Droplets className="w-4 h-4 text-cyan-400" />
            <span className="hidden md:inline">Blur</span>
          </button>
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            aria-label="Split Clip at Playhead"
            title="Split Clip at Playhead (S)"
            className="min-h-[38px] min-w-[36px] sm:min-h-[34px] sm:px-2 flex items-center justify-center gap-1 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <Scissors className="w-4 h-4 text-amber-400" />
            <span className="hidden md:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={handleSnapshotFrame}
            aria-label="Capture Frame PNG"
            title="Capture Graded Frame as PNG"
            className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleSafeMargins}
            aria-label="Toggle Safe Margins"
            aria-pressed={showSafeMargins}
            title="Broadcast Safe Margins"
            className={`min-h-[38px] min-w-[36px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
              showSafeMargins ? 'bg-amber-500/20 text-amber-300' : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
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
            className={`min-h-[38px] min-w-[36px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
              showScopes ? 'bg-sky-500/20 text-sky-300' : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
            }`}
          >
            <Activity className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="Toggle Fullscreen Preview"
            title="Fullscreen"
            className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-200 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
