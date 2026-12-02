import type { AspectRatio } from '../types/editor';
import { clamp, getCanvasDimensions } from './timelineMath';

export interface PreviewQualityConfig {
  /** Base max long-edge dimension when paused/settled (default 1280 for sharp HD preview) */
  fullLongEdge: number;
  /** Interactive scale multiplier during dragging, pinching, or scrubbing (0.55 - 1.0) */
  interactiveScale: number;
  /** Target UI state emission interval in ms (e.g. 33ms ~= 30Hz HUD sync while canvas renders at display rate) */
  uiEmitIntervalMs: number;
}

export const DEFAULT_PREVIEW_QUALITY: PreviewQualityConfig = {
  fullLongEdge: 1280,
  interactiveScale: 0.68,
  uiEmitIntervalMs: 33,
};

/**
 * Resolves efficient backing canvas dimensions based on device memory / CPU hints,
 * whether the user is actively scrubbing/dragging/pinching, and viewport size.
 * Ensures smooth frame pacing on mid-range and low-memory devices while snapping
 * back to full HD clarity when paused or settled.
 */
export function resolvePreviewRenderDimensions(params: {
  aspectRatio: AspectRatio;
  isInteracting: boolean;
  isPlaying: boolean;
  viewportCssWidth?: number;
  deviceMemoryGb?: number;
  config?: Partial<PreviewQualityConfig>;
}): { width: number; height: number; scaleTier: 'interactive' | 'playback' | 'full' } {
  const cfg: PreviewQualityConfig = { ...DEFAULT_PREVIEW_QUALITY, ...params.config };
  const isLowMem =
    typeof params.deviceMemoryGb === 'number' && params.deviceMemoryGb > 0 && params.deviceMemoryGb <= 3;

  const baseLongEdge = isLowMem ? Math.min(cfg.fullLongEdge, 960) : cfg.fullLongEdge;
  const cssConstrainedEdge =
    typeof params.viewportCssWidth === 'number' && params.viewportCssWidth > 0
      ? clamp(Math.round(params.viewportCssWidth * 1.35), 640, baseLongEdge)
      : baseLongEdge;

  if (params.isInteracting) {
    const interactiveEdge = Math.max(480, Math.round(cssConstrainedEdge * cfg.interactiveScale));
    const dims = getCanvasDimensions(params.aspectRatio, interactiveEdge);
    return { ...dims, scaleTier: 'interactive' };
  }

  if (params.isPlaying) {
    const playbackEdge = isLowMem
      ? Math.max(540, Math.round(cssConstrainedEdge * 0.78))
      : Math.max(640, Math.round(cssConstrainedEdge * 0.88));
    const dims = getCanvasDimensions(params.aspectRatio, playbackEdge);
    return { ...dims, scaleTier: 'playback' };
  }

  const dims = getCanvasDimensions(params.aspectRatio, cssConstrainedEdge);
  return { ...dims, scaleTier: 'full' };
}

/**
 * Throttles high-frequency ExoPlayer / rAF playback telemetry emissions to the React UI
 * so timeline/timecode HUD updates stay crisp without triggering redundant 60Hz full-tree diffs.
 */
export function shouldEmitThrottledFrame(
  lastEmitMs: number,
  nowMs: number,
  minIntervalMs = DEFAULT_PREVIEW_QUALITY.uiEmitIntervalMs
): boolean {
  if (lastEmitMs <= 0) return true;
  return nowMs - lastEmitMs >= Math.max(8, minIntervalMs);
}

/**
 * Reusable scratch buffer pool to eliminate per-frame TypedArray & Histogram allocations
 * during open-canvas rendering and pixel passes.
 */
export class ReusableRenderBuffers {
  private sharpnessBuffer: Uint8ClampedArray | null = null;
  private histR = new Int32Array(32);
  private histG = new Int32Array(32);
  private histB = new Int32Array(32);
  private histL = new Int32Array(32);
  private histBins = 32;

  getSharpnessBuffer(byteLength: number): Uint8ClampedArray {
    if (!this.sharpnessBuffer || this.sharpnessBuffer.length !== byteLength) {
      this.sharpnessBuffer = new Uint8ClampedArray(byteLength);
    }
    return this.sharpnessBuffer;
  }

  getHistogramScratch(bins = 32): {
    r: Int32Array;
    g: Int32Array;
    b: Int32Array;
    l: Int32Array;
  } {
    if (this.histBins !== bins) {
      this.histBins = bins;
      this.histR = new Int32Array(bins);
      this.histG = new Int32Array(bins);
      this.histB = new Int32Array(bins);
      this.histL = new Int32Array(bins);
    } else {
      this.histR.fill(0);
      this.histG.fill(0);
      this.histB.fill(0);
      this.histL.fill(0);
    }
    return {
      r: this.histR,
      g: this.histG,
      b: this.histB,
      l: this.histL,
    };
  }

  release(): void {
    this.sharpnessBuffer = null;
  }
}

export interface SmoothVideoSyncDecision {
  shouldSeek: boolean;
  targetSeekTimeSec: number;
  effectivePlaybackRate: number;
}

/**
 * Eliminates periodic ~1s hard-seek decoder flushes during active playback by using gentle
 * proportional playbackRate micro-nudges for moderate A/V drift and reserving hard seeks
 * only for scrub/pause or large desync (> 1.15s).
 */
export function computeSmoothVideoSync(params: {
  currentTimeSec: number;
  targetTimeSec: number;
  basePlaybackRate: number;
  isPlaying: boolean;
  isSeeking: boolean;
}): SmoothVideoSyncDecision {
  const baseRate = clamp(params.basePlaybackRate, 0.2, 8);
  const delta = params.targetTimeSec - params.currentTimeSec;
  const absDrift = Math.abs(delta);

  if (!params.isPlaying) {
    return {
      shouldSeek: absDrift > 0.04 && !params.isSeeking,
      targetSeekTimeSec: Math.max(0, params.targetTimeSec),
      effectivePlaybackRate: baseRate,
    };
  }

  if (absDrift > 1.15 && !params.isSeeking) {
    return {
      shouldSeek: true,
      targetSeekTimeSec: Math.max(0, params.targetTimeSec),
      effectivePlaybackRate: baseRate,
    };
  }

  if (absDrift > 0.055) {
    const nudgeMultiplier = clamp(1 + delta * 0.25, 0.92, 1.08);
    return {
      shouldSeek: false,
      targetSeekTimeSec: Math.max(0, params.targetTimeSec),
      effectivePlaybackRate: clamp(baseRate * nudgeMultiplier, 0.2, 8),
    };
  }

  return {
    shouldSeek: false,
    targetSeekTimeSec: Math.max(0, params.targetTimeSec),
    effectivePlaybackRate: baseRate,
  };
}

export function shouldRunThrottledAudioSync(
  lastSyncMs: number,
  nowMs: number,
  minIntervalMs = 95
): boolean {
  if (lastSyncMs <= 0) return true;
  return nowMs - lastSyncMs >= Math.max(24, minIntervalMs);
}

