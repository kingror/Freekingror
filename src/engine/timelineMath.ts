import type {
  AspectRatio,
  AudioConfig,
  AudioKeyframe,
  BezierCurvePoints,
  BlurRegionConfig,
  ChromaKeyConfig,
  ClipGroup,
  ClipMaskShape,
  ClipTransform,
  ColorGrade,
  EasingType,
  Keyframe,
  SpeedRampPreset,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TransitionConfig,
  TransitionType,
  VfxConfig,
} from '../types/editor';

export const DEFAULT_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  flipH: false,
  flipV: false,
};

export const DEFAULT_COLOR_GRADE: ColorGrade = {
  lutId: 'natural',
  exposure: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  sharpness: 0,
  grain: 0,
};

export const DEFAULT_VFX: VfxConfig = {
  glitch: 0,
  blur: 0,
  distortion: 0,
  bloom: 0,
  pixelate: 0,
  vhsScanlines: 0,
  cinemaBars: 0,
  mirror: 0,
  duotone: 0,
  shake: 0,
  filmBurn: 0,
  prism: 0,
  nightVision: 0,
  motionBlur: 0,
};

export const DEFAULT_CHROMA_KEY: ChromaKeyConfig = {
  enabled: false,
  color: '#00d924',
  similarity: 42,
  smoothness: 18,
  spill: 35,
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  volume: 100,
  pan: 0,
  muted: false,
  fadeIn: 0.2,
  fadeOut: 0.2,
  eqBass: 0,
  eqMid: 0,
  eqTreble: 0,
  highPassHz: 0,
  voiceIsolation: false,
  compressorEnabled: true,
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalFrames = Math.floor(safe * fps + 1e-6);
  const ff = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

export function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return `${secs}.${tenths}s`;
}

export function getProjectDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  return clips.reduce((max, clip) => Math.max(max, clip.startTime + clip.duration), 0);
}

export const BEZIER_EASING_PRESETS: Record<
  'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'spring',
  BezierCurvePoints
> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  spring: [0.22, 1.28, 0.36, 1],
};

export function getPresetBezierPoints(easing: EasingType): BezierCurvePoints {
  switch (easing) {
    case 'easeIn':
      return [...BEZIER_EASING_PRESETS.easeIn] as BezierCurvePoints;
    case 'easeOut':
      return [...BEZIER_EASING_PRESETS.easeOut] as BezierCurvePoints;
    case 'easeInOut':
      return [...BEZIER_EASING_PRESETS.easeInOut] as BezierCurvePoints;
    case 'linear':
    default:
      return [...BEZIER_EASING_PRESETS.linear] as BezierCurvePoints;
  }
}

export function clampBezierPoints(pts: BezierCurvePoints): BezierCurvePoints {
  return [
    Number(clamp(pts[0], 0, 1).toFixed(2)),
    Number(clamp(pts[1], -0.4, 1.4).toFixed(2)),
    Number(clamp(pts[2], 0, 1).toFixed(2)),
    Number(clamp(pts[3], -0.4, 1.4).toFixed(2)),
  ];
}

function sampleCubicBezier1D(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function sampleCubicBezierDerivative(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/**
 * Evaluates a CSS-style cubic-bezier(x1, y1, x2, y2) curve for normalized progress t in [0, 1].
 */
export function solveCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const targetX = clamp(t, 0, 1);
  if (targetX <= 0) return 0;
  if (targetX >= 1) return 1;

  const cx1 = clamp(x1, 0, 1);
  const cx2 = clamp(x2, 0, 1);

  if (Math.abs(cx1 - y1) < 1e-4 && Math.abs(cx2 - y2) < 1e-4) {
    return targetX;
  }

  let u = targetX;
  for (let i = 0; i < 6; i++) {
    const err = sampleCubicBezier1D(u, cx1, cx2) - targetX;
    if (Math.abs(err) < 1e-5) break;
    const deriv = sampleCubicBezierDerivative(u, cx1, cx2);
    if (Math.abs(deriv) < 1e-5) break;
    u = clamp(u - err / deriv, 0, 1);
  }

  // Binary search refinement when Newton stalls near flat tangents
  if (Math.abs(sampleCubicBezier1D(u, cx1, cx2) - targetX) > 1e-4) {
    let lo = 0;
    let hi = 1;
    u = targetX;
    for (let i = 0; i < 14; i++) {
      const val = sampleCubicBezier1D(u, cx1, cx2);
      if (Math.abs(val - targetX) < 1e-5) break;
      if (val < targetX) lo = u;
      else hi = u;
      u = (lo + hi) * 0.5;
    }
  }

  return sampleCubicBezier1D(u, y1, y2);
}

export function applyEasing(
  t: number,
  easing: EasingType,
  bezier?: BezierCurvePoints
): number {
  const u = clamp(t, 0, 1);
  switch (easing) {
    case 'bezier': {
      const pts = bezier ?? BEZIER_EASING_PRESETS.easeInOut;
      return solveCubicBezier(u, pts[0], pts[1], pts[2], pts[3]);
    }
    case 'easeIn':
      return u * u * u;
    case 'easeOut':
      return 1 - Math.pow(1 - u, 3);
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'linear':
    default:
      return u;
  }
}

export function evaluateKeyframeArray(
  keyframes: Keyframe[] | undefined,
  baseTransform: ClipTransform,
  localTime: number,
  maxDuration = 600
): ClipTransform {
  const base = { ...baseTransform };
  if (!keyframes || keyframes.length === 0) {
    return base;
  }

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  const t = clamp(localTime, 0, Math.max(0.05, maxDuration));

  if (t <= sorted[0].time) {
    const k = sorted[0];
    return { ...base, x: k.x, y: k.y, scale: k.scale, rotation: k.rotation, opacity: k.opacity };
  }

  const last = sorted[sorted.length - 1];
  if (t >= last.time) {
    return { ...base, x: last.x, y: last.y, scale: last.scale, rotation: last.rotation, opacity: last.opacity };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = Math.max(1e-5, b.time - a.time);
      const progress = applyEasing((t - a.time) / span, b.easing, b.bezier);
      const lerp = (v1: number, v2: number) => v1 + (v2 - v1) * progress;
      return {
        ...base,
        x: lerp(a.x, b.x),
        y: lerp(a.y, b.y),
        scale: lerp(a.scale, b.scale),
        rotation: lerp(a.rotation, b.rotation),
        opacity: lerp(a.opacity, b.opacity),
      };
    }
  }

  return base;
}

export function evaluateKeyframes(clip: TimelineClip, localTime: number): ClipTransform {
  return evaluateKeyframeArray(clip.keyframes, clip.transform, localTime, clip.duration);
}

/**
 * Composes a child transform inside a parent (track or clip group) transform space
 * so animating an entire track or clip group moves/scales/rotates/fades all child clips simultaneously.
 */
export function composeNestedTransforms(
  childTf: ClipTransform,
  parentTf: ClipTransform
): ClipTransform {
  const pScale = clamp(parentTf.scale, 0.05, 5);
  const rad = (parentTf.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = childTf.x * pScale;
  const sy = childTf.y * pScale;
  const rotX = sx * cos - sy * sin;
  const rotY = sx * sin + sy * cos;

  return {
    x: Number((parentTf.x + rotX).toFixed(4)),
    y: Number((parentTf.y + rotY).toFixed(4)),
    scale: Number(clamp(childTf.scale * pScale, 0.05, 6).toFixed(4)),
    rotation: Number((childTf.rotation + parentTf.rotation).toFixed(2)),
    opacity: Number(clamp(childTf.opacity * parentTf.opacity, 0, 1).toFixed(4)),
    flipH: childTf.flipH !== parentTf.flipH,
    flipV: childTf.flipV !== parentTf.flipV,
  };
}

export function evaluateClipEffectiveTransform(
  clip: TimelineClip,
  localTime: number,
  playhead: number,
  tracks?: TimelineTrack[],
  groups?: ClipGroup[]
): ClipTransform {
  let effective = evaluateKeyframes(clip, localTime);

  if (tracks && tracks.length > 0) {
    const track = tracks.find((t) => t.id === clip.trackId);
    if (track && ((track.keyframes && track.keyframes.length > 0) || track.transform)) {
      const trackBase = track.transform ?? DEFAULT_TRANSFORM;
      const trackTf = evaluateKeyframeArray(track.keyframes, trackBase, playhead, 3600);
      effective = composeNestedTransforms(effective, trackTf);
    }
  }

  if (groups && groups.length > 0) {
    for (const grp of groups) {
      if (!grp.clipIds.includes(clip.id)) continue;
      if ((grp.keyframes && grp.keyframes.length > 0) || grp.transform) {
        const grpTf = evaluateKeyframeArray(
          grp.keyframes,
          grp.transform ?? DEFAULT_TRANSFORM,
          playhead,
          3600
        );
        effective = composeNestedTransforms(effective, grpTf);
      }
    }
  }

  return effective;
}

export function evaluateAudioKeyframes(
  clip: TimelineClip,
  localTime: number
): { volume: number; pan: number } {
  const base = {
    volume: clip.audio.volume,
    pan: clip.audio.pan ?? 0,
  };
  if (!clip.audioKeyframes || clip.audioKeyframes.length === 0) {
    return base;
  }

  const sorted = [...clip.audioKeyframes].sort((a, b) => a.time - b.time);
  const t = clamp(localTime, 0, clip.duration);

  if (t <= sorted[0].time) {
    return { volume: sorted[0].volume, pan: sorted[0].pan };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.time) {
    return { volume: last.volume, pan: last.pan };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = Math.max(1e-5, b.time - a.time);
      const progress = applyEasing((t - a.time) / span, b.easing, b.bezier);
      return {
        volume: a.volume + (b.volume - a.volume) * progress,
        pan: a.pan + (b.pan - a.pan) * progress,
      };
    }
  }
  return base;
}

export function getEffectiveSpeedAtTime(
  baseSpeed: number,
  ramp: SpeedRampPreset,
  progress01: number
): number {
  const p = clamp(progress01, 0, 1);
  let multiplier = 1;
  switch (ramp) {
    case 'ease':
      multiplier = 0.6 + 0.8 * Math.sin(p * Math.PI);
      break;
    case 'hero':
      multiplier = p < 0.25 ? 2.2 : p < 0.72 ? 0.45 : 2.0;
      break;
    case 'bullet':
      multiplier = p > 0.3 && p < 0.7 ? 0.3 : 1.8;
      break;
    case 'montage':
      multiplier = 0.75 + 2.5 * Math.pow(p, 2);
      break;
    case 'none':
    default:
      multiplier = 1;
      break;
  }
  return clamp(baseSpeed * multiplier, 0.15, 16);
}

export function splitClipAtTime(
  clip: TimelineClip,
  timelineTime: number,
  minClipDuration = 0.2
): [TimelineClip, TimelineClip] | null {
  const localSplit = timelineTime - clip.startTime;
  if (localSplit <= minClipDuration || localSplit >= clip.duration - minClipDuration) {
    return null;
  }

  const leftDuration = Number(localSplit.toFixed(3));
  const rightDuration = Number((clip.duration - leftDuration).toFixed(3));

  const leftKeyframes: Keyframe[] = [];
  const rightKeyframes: Keyframe[] = [];
  for (const kf of clip.keyframes) {
    if (kf.time <= leftDuration) {
      leftKeyframes.push({ ...kf });
    } else {
      rightKeyframes.push({ ...kf, time: Number((kf.time - leftDuration).toFixed(3)) });
    }
  }

  const leftAudioKf: AudioKeyframe[] = [];
  const rightAudioKf: AudioKeyframe[] = [];
  for (const akf of clip.audioKeyframes ?? []) {
    if (akf.time <= leftDuration) {
      leftAudioKf.push({ ...akf });
    } else {
      rightAudioKf.push({ ...akf, time: Number((akf.time - leftDuration).toFixed(3)) });
    }
  }

  const rawFadeIn = clip.kind === 'audio' ? clip.audio.fadeIn : clip.fadeIn ?? 0;
  const rawFadeOut = clip.kind === 'audio' ? clip.audio.fadeOut : clip.fadeOut ?? 0;
  const leftFadeIn = Number(Math.min(leftDuration, Math.max(0, rawFadeIn)).toFixed(2));
  const rightFadeOut = Number(Math.min(rightDuration, Math.max(0, rawFadeOut)).toFixed(2));

  const leftClip: TimelineClip = {
    ...clip,
    duration: leftDuration,
    keyframes: leftKeyframes,
    audioKeyframes: leftAudioKf,
    fadeIn: leftFadeIn,
    fadeOut: 0,
    audio: {
      ...clip.audio,
      fadeIn: Number(Math.min(leftDuration, Math.max(0, clip.audio.fadeIn)).toFixed(2)),
      fadeOut: 0,
    },
    transform: { ...clip.transform },
    colorGrade: { ...clip.colorGrade },
    vfx: { ...clip.vfx },
    chromaKey: { ...clip.chromaKey },
    ...(clip.motionPreset ? { motionPreset: { ...clip.motionPreset } } : {}),
    ...(clip.neon ? { neon: { ...clip.neon } } : {}),
    transitionIn: { ...clip.transitionIn },
  };

  const rightClip: TimelineClip = {
    ...clip,
    id: `${clip.id}_part_${Math.random().toString(36).slice(2, 7)}`,
    name: `${clip.name} (2)`,
    startTime: Number((clip.startTime + leftDuration).toFixed(3)),
    duration: rightDuration,
    sourceOffset: Number((clip.sourceOffset + leftDuration * clip.speed).toFixed(3)),
    keyframes: rightKeyframes,
    audioKeyframes: rightAudioKf,
    fadeIn: 0,
    fadeOut: rightFadeOut,
    audio: {
      ...clip.audio,
      fadeIn: 0,
      fadeOut: Number(Math.min(rightDuration, Math.max(0, clip.audio.fadeOut)).toFixed(2)),
    },
    transform: { ...clip.transform },
    colorGrade: { ...clip.colorGrade },
    vfx: { ...clip.vfx },
    chromaKey: { ...clip.chromaKey },
    ...(clip.motionPreset ? { motionPreset: { ...clip.motionPreset } } : {}),
    ...(clip.neon ? { neon: { ...clip.neon } } : {}),
    transitionIn: { type: 'none', duration: 0.5 },
  };

  return [leftClip, rightClip];
}

export function isClipCompatibleWithTrack(
  clip: TimelineClip,
  track: TimelineTrack
): boolean {
  if (clip.kind === 'audio') return track.type === 'audio';
  if (clip.kind === 'text') return track.type === 'text' || track.type === 'overlay';
  if (clip.kind === 'emoji') return track.type === 'text' || track.type === 'overlay';
  return track.type === 'video' || track.type === 'overlay';
}

export function moveClipToTrackAndTime(
  clip: TimelineClip,
  targetTrack: TimelineTrack,
  newStartTime: number
): TimelineClip {
  const safeStart = Math.max(0, Number(newStartTime.toFixed(3)));
  if (!isClipCompatibleWithTrack(clip, targetTrack)) {
    return { ...clip, startTime: safeStart };
  }
  return {
    ...clip,
    trackId: targetTrack.id,
    startTime: safeStart,
  };
}

export function adjustClipDuration(
  clip: TimelineClip,
  newDuration: number,
  minDur = 0.25,
  maxDur = 300
): TimelineClip {
  const clampedDur = Number(clamp(newDuration, minDur, maxDur).toFixed(3));
  return {
    ...clip,
    duration: clampedDur,
    keyframes: clip.keyframes.filter((k) => k.time <= clampedDur + 0.01),
    audioKeyframes: (clip.audioKeyframes ?? []).filter((k) => k.time <= clampedDur + 0.01),
  };
}

export function nudgeClipStart(
  clip: TimelineClip,
  deltaFrames: number,
  fps = 30
): TimelineClip {
  const next = Math.max(0, clip.startTime + deltaFrames / fps);
  return { ...clip, startTime: Number(next.toFixed(3)) };
}

export function insertClipAtFront(
  clips: TimelineClip[],
  newClip: TimelineClip,
  trackId: string
): TimelineClip[] {
  const shift = Number(Math.max(0.25, newClip.duration).toFixed(3));
  const inserted: TimelineClip = { ...newClip, trackId, startTime: 0 };
  const shifted = clips.map((c) =>
    c.trackId === trackId
      ? { ...c, startTime: Number((c.startTime + shift).toFixed(3)) }
      : c
  );
  return [inserted, ...shifted];
}

export function appendClipAtBack(
  clips: TimelineClip[],
  newClip: TimelineClip,
  trackId: string
): TimelineClip[] {
  const laneEnd = clips
    .filter((c) => c.trackId === trackId)
    .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  const appended: TimelineClip = {
    ...newClip,
    trackId,
    startTime: Number(laneEnd.toFixed(3)),
  };
  return [...clips, appended];
}

export function insertClipAtTime(
  clips: TimelineClip[],
  newClip: TimelineClip,
  trackId: string,
  startTime: number,
  ripple = false
): TimelineClip[] {
  const safeStart = Math.max(0, Number(startTime.toFixed(3)));
  const inserted: TimelineClip = { ...newClip, trackId, startTime: safeStart };
  if (!ripple) {
    return [...clips, inserted];
  }
  const shift = Number(Math.max(0.25, newClip.duration).toFixed(3));
  const updated = clips.map((c) =>
    c.trackId === trackId && c.startTime >= safeStart - 0.05
      ? { ...c, startTime: Number((c.startTime + shift).toFixed(3)) }
      : c
  );
  return [...updated, inserted];
}

export function rippleDeleteClip(clips: TimelineClip[], clipId: string): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;
  const remaining = clips.filter((c) => c.id !== clipId);
  const gap = target.duration;
  return remaining.map((c) =>
    c.trackId === target.trackId && c.startTime >= target.startTime + target.duration - 0.05
      ? { ...c, startTime: Math.max(0, Number((c.startTime - gap).toFixed(3))) }
      : c
  );
}

export function compactTrackGaps(
  clips: TimelineClip[],
  trackId: string
): TimelineClip[] {
  const laneClips = clips
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => a.startTime - b.startTime);
  if (laneClips.length === 0) return clips;

  let cursor = 0;
  const newStartMap = new Map<string, number>();
  for (const c of laneClips) {
    newStartMap.set(c.id, Number(cursor.toFixed(3)));
    cursor += c.duration;
  }

  return clips.map((c) =>
    newStartMap.has(c.id) ? { ...c, startTime: newStartMap.get(c.id)! } : c
  );
}

/**
 * Generates smooth AudioKeyframe ducking automation on targetClip
 * whenever any duckTrigger clip (voiceover/SFX) overlaps it on the timeline.
 */
export function computeAutoDuckKeyframes(
  targetClip: TimelineClip,
  duckTriggers: TimelineClip[],
  duckVolume = 32
): AudioKeyframe[] {
  const tStart = targetClip.startTime;
  const tEnd = targetClip.startTime + targetClip.duration;
  const baseVol = Math.round(clamp(targetClip.audio.volume || 100, 10, 500));
  const duckedVol = Math.round(clamp(duckVolume, 5, baseVol));
  const pan = targetClip.audio.pan ?? 0;

  const rawIntervals: [number, number][] = [];
  for (const trig of duckTriggers) {
    if (trig.id === targetClip.id) continue;
    const s = Math.max(tStart, trig.startTime - 0.12);
    const e = Math.min(tEnd, trig.startTime + trig.duration + 0.12);
    if (e - s > 0.08) {
      rawIntervals.push([s - tStart, e - tStart]);
    }
  }

  if (rawIntervals.length === 0) {
    return [];
  }

  rawIntervals.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [rawIntervals[0]];
  for (let i = 1; i < rawIntervals.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawIntervals[i];
    if (curr[0] <= prev[1] + 0.35) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([...curr]);
    }
  }

  const out: AudioKeyframe[] = [];
  const pushKf = (time: number, vol: number, suffix: string) => {
    const clampedT = Number(clamp(time, 0, targetClip.duration).toFixed(3));
    if (out.length > 0 && Math.abs(out[out.length - 1].time - clampedT) < 0.04) {
      out[out.length - 1].volume = vol;
      return;
    }
    out.push({
      id: `akf_duck_${suffix}_${Math.round(clampedT * 1000)}`,
      time: clampedT,
      easing: 'easeInOut',
      volume: vol,
      pan,
    });
  };

  if (merged[0][0] > 0.25) {
    pushKf(0, baseVol, 'start');
  }

  merged.forEach(([localS, localE], idx) => {
    const rampInStart = Math.max(0, localS - 0.25);
    const rampOutEnd = Math.min(targetClip.duration, localE + 0.35);
    if (rampInStart > 0.05) {
      pushKf(rampInStart, baseVol, `pre_${idx}`);
    }
    pushKf(localS, duckedVol, `in_${idx}`);
    pushKf(localE, duckedVol, `hold_${idx}`);
    if (rampOutEnd < targetClip.duration - 0.05) {
      pushKf(rampOutEnd, baseVol, `post_${idx}`);
    }
  });

  const lastE = merged[merged.length - 1][1];
  if (lastE < targetClip.duration - 0.2) {
    pushKf(targetClip.duration, baseVol, 'end');
  }

  return out;
}

export function computeSnapResult(
  candidateTime: number,
  clips: TimelineClip[],
  excludeClipId: string,
  playhead: number,
  thresholdSeconds: number,
  extraTargets: number[] = []
): { time: number; snappedTo: number | null } {
  const safeCandidate = Math.max(0, candidateTime);
  const targets: number[] = [0, playhead, ...extraTargets];
  for (const c of clips) {
    if (c.id === excludeClipId) continue;
    targets.push(c.startTime, c.startTime + c.duration);
  }

  let best = safeCandidate;
  let bestDist = thresholdSeconds;
  let snappedTo: number | null = null;
  for (const target of targets) {
    const dist = Math.abs(safeCandidate - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = target;
      snappedTo = Number(target.toFixed(3));
    }
  }
  return { time: Number(best.toFixed(3)), snappedTo };
}

export function findSnapTime(
  candidateTime: number,
  clips: TimelineClip[],
  excludeClipId: string,
  playhead: number,
  thresholdSeconds: number,
  extraTargets: number[] = []
): number {
  return computeSnapResult(
    candidateTime,
    clips,
    excludeClipId,
    playhead,
    thresholdSeconds,
    extraTargets
  ).time;
}

export function getTimelineGridStep(zoomPxPerSec: number): number {
  if (zoomPxPerSec >= 100) return 0.25;
  if (zoomPxPerSec >= 55) return 0.5;
  return 1;
}

export function quantizeToFrameBoundary(timeSec: number, fps = 30): number {
  const safeFps = Math.max(1, fps);
  const safeTime = Math.max(0, timeSec);
  return Math.max(0, Number((Math.round(safeTime * safeFps) / safeFps).toFixed(3)));
}

export function computeGridAwareSnapResult(params: {
  candidateTime: number;
  clips: TimelineClip[];
  excludeClipIds?: string[];
  playhead: number;
  thresholdSeconds: number;
  markerTimes?: number[];
  snapEnabled: boolean;
  gridSnapEnabled: boolean;
  beatSnapEnabled?: boolean;
  beatMarkerTimes?: number[];
  gridStepSec: number;
  fps?: number;
}): {
  time: number;
  snappedTo: number | null;
  snapKind: 'magnetic' | 'grid' | 'frame' | 'beat' | null;
} {
  const {
    candidateTime,
    clips,
    excludeClipIds = [],
    playhead,
    thresholdSeconds,
    markerTimes = [],
    snapEnabled,
    gridSnapEnabled,
    beatSnapEnabled = false,
    beatMarkerTimes = [],
    gridStepSec,
    fps = 30,
  } = params;

  const safeCandidate = Math.max(0, candidateTime);
  const excluded = new Set(excludeClipIds);

  if (beatSnapEnabled && beatMarkerTimes.length > 0) {
    const nearest = findNearestBeatTime(safeCandidate, beatMarkerTimes);
    if (nearest.snappedTo !== null) {
      return { time: nearest.time, snappedTo: nearest.snappedTo, snapKind: 'beat' };
    }
  }

  if (snapEnabled) {
    const targets: number[] = [0, playhead, ...markerTimes];
    for (const c of clips) {
      if (excluded.has(c.id)) continue;
      targets.push(c.startTime, c.startTime + c.duration);
    }

    let best = safeCandidate;
    let bestDist = thresholdSeconds;
    let snappedTo: number | null = null;
    for (const target of targets) {
      const dist = Math.abs(safeCandidate - target);
      if (dist < bestDist) {
        bestDist = dist;
        best = target;
        snappedTo = Number(target.toFixed(3));
      }
    }
    if (snappedTo !== null) {
      return { time: Number(best.toFixed(3)), snappedTo, snapKind: 'magnetic' };
    }
  }

  if (gridSnapEnabled) {
    const safeStep = Math.max(0.05, gridStepSec);
    const gridTarget = Math.max(
      0,
      Number((Math.round(safeCandidate / safeStep) * safeStep).toFixed(3))
    );
    const gridThreshold = Math.max(thresholdSeconds, Math.min(0.22, safeStep * 0.35));
    if (Math.abs(safeCandidate - gridTarget) <= gridThreshold) {
      return { time: gridTarget, snappedTo: gridTarget, snapKind: 'grid' };
    }
    return {
      time: quantizeToFrameBoundary(safeCandidate, fps),
      snappedTo: null,
      snapKind: 'frame',
    };
  }

  return { time: Number(safeCandidate.toFixed(3)), snappedTo: null, snapKind: null };
}

export function clampTrimEdit(
  origStart: number,
  origDuration: number,
  origOffset: number,
  mode: 'trimLeft' | 'trimRight',
  deltaSec: number,
  minDur = 0.3,
  maxAssetDuration?: number
): { startTime: number; duration: number; sourceOffset: number } {
  if (mode === 'trimLeft') {
    const maxRightShift = origDuration - minDur;
    const minLeftShift = Math.max(-origStart, -origOffset);
    const clampedShift = clamp(deltaSec, minLeftShift, maxRightShift);
    return {
      startTime: Number((origStart + clampedShift).toFixed(3)),
      duration: Number((origDuration - clampedShift).toFixed(3)),
      sourceOffset: Math.max(0, Number((origOffset + clampedShift).toFixed(3))),
    };
  }

  const maxDur =
    maxAssetDuration && maxAssetDuration > 0
      ? Math.max(minDur, maxAssetDuration - origOffset)
      : 300;
  const nextDur = clamp(origDuration + deltaSec, minDur, maxDur);
  return {
    startTime: origStart,
    duration: Number(nextDur.toFixed(3)),
    sourceOffset: origOffset,
  };
}

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  maxLongEdge = 1280
): { width: number; height: number } {
  const makeEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  switch (aspectRatio) {
    case '9:16':
      return { width: makeEven((maxLongEdge * 9) / 16), height: makeEven(maxLongEdge) };
    case '1:1':
      return { width: makeEven(maxLongEdge * 0.8), height: makeEven(maxLongEdge * 0.8) };
    case '4:5':
      return { width: makeEven(maxLongEdge * 0.72), height: makeEven(maxLongEdge * 0.9) };
    case '21:9':
      return { width: makeEven(maxLongEdge), height: makeEven((maxLongEdge * 9) / 21) };
    case '16:9':
    default:
      return { width: makeEven(maxLongEdge), height: makeEven((maxLongEdge * 9) / 16) };
  }
}

export function computeAudioGainAtTime(clip: TimelineClip, localTime: number): number {
  if (clip.audio.muted) return 0;
  const kfAudio = evaluateAudioKeyframes(clip, localTime);
  const baseGain = clamp(kfAudio.volume / 100, 0, 5);
  let envelope = 1;
  if (clip.audio.fadeIn > 0 && localTime < clip.audio.fadeIn) {
    envelope *= clamp(localTime / clip.audio.fadeIn, 0, 1);
  }
  const timeToEnd = clip.duration - localTime;
  if (clip.audio.fadeOut > 0 && timeToEnd < clip.audio.fadeOut) {
    envelope *= clamp(timeToEnd / clip.audio.fadeOut, 0, 1);
  }
  return baseGain * envelope;
}

export type PipPresetId =
  | 'reset'
  | 'topLeft'
  | 'topRight'
  | 'bottomLeft'
  | 'bottomRight'
  | 'splitLeft'
  | 'splitRight';

export function getPipPresetPatch(preset: PipPresetId): {
  transform: Partial<ClipTransform>;
  mask: ClipMaskShape;
} {
  switch (preset) {
    case 'topLeft':
      return { transform: { x: -0.28, y: -0.26, scale: 0.38 }, mask: 'rounded' };
    case 'topRight':
      return { transform: { x: 0.28, y: -0.26, scale: 0.38 }, mask: 'rounded' };
    case 'bottomLeft':
      return { transform: { x: -0.28, y: 0.26, scale: 0.38 }, mask: 'rounded' };
    case 'bottomRight':
      return { transform: { x: 0.28, y: 0.26, scale: 0.38 }, mask: 'rounded' };
    case 'splitLeft':
      return { transform: { x: -0.25, y: 0, scale: 1 }, mask: 'splitLeft' };
    case 'splitRight':
      return { transform: { x: 0.25, y: 0, scale: 1 }, mask: 'splitRight' };
    case 'reset':
    default:
      return { transform: { x: 0, y: 0, scale: 1, rotation: 0 }, mask: 'none' };
  }
}

export interface TimelineClipSeam {
  id: string;
  trackId: string;
  time: number;
  leftClipId: string;
  rightClipId: string;
  leftClipName: string;
  rightClipName: string;
  transition: TransitionConfig;
}

export function findTimelineClipSeams(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  maxGapSeconds = 0.6
): TimelineClipSeam[] {
  const seams: TimelineClipSeam[] = [];
  for (const track of tracks) {
    if (track.type === 'audio') continue;
    const laneClips = clips
      .filter((c) => c.trackId === track.id)
      .sort((a, b) => a.startTime - b.startTime);

    for (let i = 0; i < laneClips.length - 1; i++) {
      const left = laneClips[i];
      const right = laneClips[i + 1];
      const leftEnd = left.startTime + left.duration;
      const gap = right.startTime - leftEnd;
      const maxOverlap = Math.min(left.duration, right.duration) * 0.5;
      if (gap >= -maxOverlap && gap <= maxGapSeconds) {
        seams.push({
          id: `${left.id}__${right.id}`,
          trackId: track.id,
          time: Number(right.startTime.toFixed(3)),
          leftClipId: left.id,
          rightClipId: right.id,
          leftClipName: left.name,
          rightClipName: right.name,
          transition: { ...right.transitionIn },
        });
      }
    }
  }
  return seams;
}

export function applyTransitionBetweenClips(
  clips: TimelineClip[],
  rightClipId: string,
  type: TransitionType,
  duration = 0.7,
  leftClipId?: string | null
): TimelineClip[] {
  const right = clips.find((c) => c.id === rightClipId);
  if (!right) return clips;
  const left = leftClipId ? clips.find((c) => c.id === leftClipId) : undefined;
  const maxAllowed = Math.max(0.2, right.duration * 0.9);
  const clampedDur = Number(clamp(duration, 0.2, Math.min(2.5, maxAllowed)).toFixed(2));

  let nextRightStart = right.startTime;
  if (left && left.trackId === right.trackId) {
    const leftEnd = left.startTime + left.duration;
    const gap = right.startTime - leftEnd;
    if (gap > 0.01 && gap <= 0.6) {
      nextRightStart = Number(leftEnd.toFixed(3));
    }
  }

  return clips.map((c) =>
    c.id === rightClipId
      ? {
          ...c,
          startTime: nextRightStart,
          transitionIn: { type, duration: clampedDur },
        }
      : c
  );
}

/**
 * Analyzes an audio waveform peak array (0..1) and returns timeline timestamps
 * for transient beats spaced at least `minSpacingSec` apart.
 */
export function detectBeatMarkerTimes(
  waveform: number[] | undefined,
  clipStartTime: number,
  clipDuration: number,
  minSpacingSec = 0.75,
  maxMarkers = 16
): number[] {
  const safeDur = Math.max(0.5, clipDuration);
  if (!waveform || waveform.length < 4) {
    // Fallback rhythmic grid every 1.0s when waveform is unavailable
    const times: number[] = [];
    const step = Math.max(0.5, minSpacingSec);
    for (let t = step; t < safeDur - 0.15 && times.length < maxMarkers; t += step) {
      times.push(Number((clipStartTime + t).toFixed(2)));
    }
    return times;
  }

  const avg = waveform.reduce((acc, v) => acc + v, 0) / waveform.length;
  const threshold = Math.max(0.35, avg * 1.18);
  const beats: number[] = [];
  let lastBeatTime = -minSpacingSec;

  for (let i = 1; i < waveform.length - 1; i++) {
    const prev = waveform[i - 1];
    const curr = waveform[i];
    const next = waveform[i + 1];
    if (curr >= threshold && curr >= prev && curr >= next) {
      const timeSec = clipStartTime + (i / (waveform.length - 1)) * safeDur;
      if (timeSec - lastBeatTime >= minSpacingSec && timeSec < clipStartTime + safeDur - 0.1) {
        beats.push(Number(timeSec.toFixed(2)));
        lastBeatTime = timeSec;
        if (beats.length >= maxMarkers) break;
      }
    }
  }

  if (beats.length === 0) {
    const step = Math.max(0.8, minSpacingSec);
    for (let t = step; t < safeDur - 0.15 && beats.length < maxMarkers; t += step) {
      beats.push(Number((clipStartTime + t).toFixed(2)));
    }
  }
  return beats;
}

export function isTrackIsolatedUnlocked(
  tracks: TimelineTrack[],
  activeTrackId: string
): boolean {
  const others = tracks.filter((t) => t.id !== activeTrackId);
  const active = tracks.find((t) => t.id === activeTrackId);
  if (!active || others.length === 0) return false;
  return !active.locked && others.every((t) => t.locked);
}

/**
 * Locks every track except `activeTrackId` (which is kept unlocked).
 * If all other tracks are already locked while `activeTrackId` is unlocked, unlocks all tracks.
 */
export function toggleLockAllOtherTracks(
  tracks: TimelineTrack[],
  activeTrackId: string
): TimelineTrack[] {
  const alreadyIsolated = isTrackIsolatedUnlocked(tracks, activeTrackId);
  if (alreadyIsolated) {
    return tracks.map((t) => ({ ...t, locked: false }));
  }
  return tracks.map((t) => ({
    ...t,
    locked: t.id !== activeTrackId,
  }));
}

export function getClipFadeDurations(clip: TimelineClip): { fadeIn: number; fadeOut: number } {
  const dur = Math.max(0, clip.duration);
  const rawIn = clip.kind === 'audio' ? clip.audio.fadeIn : clip.fadeIn ?? 0;
  const rawOut = clip.kind === 'audio' ? clip.audio.fadeOut : clip.fadeOut ?? 0;
  const fadeIn = clamp(Number.isFinite(rawIn) ? rawIn : 0, 0, dur);
  const fadeOut = clamp(Number.isFinite(rawOut) ? rawOut : 0, 0, Math.max(0, dur - fadeIn));
  return {
    fadeIn: Number(fadeIn.toFixed(2)),
    fadeOut: Number(fadeOut.toFixed(2)),
  };
}

export function clampClipFadeEdit(
  clip: TimelineClip,
  edge: 'fadeIn' | 'fadeOut',
  candidateSeconds: number
): number {
  const { fadeIn, fadeOut } = getClipFadeDurations(clip);
  const safeDur = Math.max(0, clip.duration);
  const maxAllowed =
    edge === 'fadeIn' ? Math.max(0, safeDur - fadeOut) : Math.max(0, safeDur - fadeIn);
  const clamped = clamp(Number.isFinite(candidateSeconds) ? candidateSeconds : 0, 0, maxAllowed);
  return Number(clamped.toFixed(2));
}

export function applyClipFadeEdit(
  clip: TimelineClip,
  edge: 'fadeIn' | 'fadeOut',
  candidateSeconds: number
): TimelineClip {
  const nextVal = clampClipFadeEdit(clip, edge, candidateSeconds);
  if (clip.kind === 'audio') {
    return {
      ...clip,
      fadeIn: edge === 'fadeIn' ? nextVal : clip.fadeIn ?? clip.audio.fadeIn,
      fadeOut: edge === 'fadeOut' ? nextVal : clip.fadeOut ?? clip.audio.fadeOut,
      audio: {
        ...clip.audio,
        [edge]: nextVal,
      },
    };
  }
  if (clip.kind === 'video') {
    return {
      ...clip,
      [edge]: nextVal,
      audio: {
        ...clip.audio,
        [edge]: nextVal,
      },
    };
  }
  return {
    ...clip,
    [edge]: nextVal,
  };
}

export function computeClipVisualFadeOpacity(clip: TimelineClip, localTime: number): number {
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, Math.max(0, clip.duration));
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, Math.max(0, clip.duration - fadeIn));
  let mult = 1;
  if (fadeIn > 0 && localTime < fadeIn) {
    mult *= clamp(localTime / fadeIn, 0, 1);
  }
  const timeToEnd = clip.duration - localTime;
  if (fadeOut > 0 && timeToEnd < fadeOut) {
    mult *= clamp(timeToEnd / fadeOut, 0, 1);
  }
  return clamp(mult, 0, 1);
}

export function isBeatMarker(marker: TimelineMarker): boolean {
  return (
    marker.id.startsWith('mk_beat_') ||
    marker.color.toLowerCase() === '#f97316' ||
    marker.label.toLowerCase().includes('beat')
  );
}

export function extractBeatMarkerTimes(markers: TimelineMarker[]): number[] {
  const times = markers
    .filter(isBeatMarker)
    .map((m) => Number(Math.max(0, m.time).toFixed(3)))
    .sort((a, b) => a - b);
  const unique: number[] = [];
  for (const t of times) {
    if (unique.length === 0 || Math.abs(t - unique[unique.length - 1]) > 1e-4) {
      unique.push(t);
    }
  }
  return unique;
}

export function findNearestBeatTime(
  candidateTime: number,
  beatTimes: number[]
): { time: number; snappedTo: number | null } {
  const safeCandidate = Math.max(0, Number.isFinite(candidateTime) ? candidateTime : 0);
  if (beatTimes.length === 0) {
    return { time: Number(safeCandidate.toFixed(3)), snappedTo: null };
  }
  let best = beatTimes[0];
  let bestDist = Math.abs(safeCandidate - best);
  for (let i = 1; i < beatTimes.length; i++) {
    const t = beatTimes[i];
    const dist = Math.abs(safeCandidate - t);
    if (dist < bestDist - 1e-6) {
      bestDist = dist;
      best = t;
    }
  }
  const rounded = Math.max(0, Number(best.toFixed(3)));
  return { time: rounded, snappedTo: rounded };
}

export function alignClipsToBeatMarkers(params: {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  beatTimes: number[];
  excludeClipIds?: string[];
  preserveOriginClips?: boolean;
  targetClipIds?: string[];
}): TimelineClip[] {
  const {
    clips,
    tracks,
    beatTimes,
    excludeClipIds = [],
    preserveOriginClips = false,
    targetClipIds,
  } = params;
  if (beatTimes.length === 0) return clips;

  const lockedTrackIds = new Set(tracks.filter((t) => t.locked).map((t) => t.id));
  const excluded = new Set(excludeClipIds);
  const targetSet = targetClipIds ? new Set(targetClipIds) : null;

  return clips.map((clip) => {
    if (lockedTrackIds.has(clip.trackId) || excluded.has(clip.id)) return clip;
    if (targetSet && !targetSet.has(clip.id)) return clip;
    if (preserveOriginClips && clip.startTime <= 0.001) return clip;
    const { time } = findNearestBeatTime(clip.startTime, beatTimes);
    if (Math.abs(time - clip.startTime) <= 1e-4) return clip;
    return { ...clip, startTime: time };
  });
}

export const MIN_WAVEFORM_ZOOM = 0.5;
export const MAX_WAVEFORM_ZOOM = 4.0;
export const WAVEFORM_ZOOM_STEP = 0.5;

export function clampWaveformVerticalZoom(zoom: number): number {
  const safe = Number.isFinite(zoom) ? zoom : 1;
  const clamped = clamp(safe, MIN_WAVEFORM_ZOOM, MAX_WAVEFORM_ZOOM);
  return Number((Math.round(clamped * 10) / 10).toFixed(1));
}

export function computeWaveformBarHeightPct(
  sampleValue: number,
  verticalZoom = 1
): number {
  const safeSample = clamp(Number.isFinite(sampleValue) ? sampleValue : 0, 0, 1);
  const safeZoom = clampWaveformVerticalZoom(verticalZoom);
  return Math.round(clamp(safeSample * 75 * safeZoom, 4, 96));
}

export function isWaveformPeakHot(
  sampleValue: number,
  verticalZoom = 1
): boolean {
  const safeSample = clamp(Number.isFinite(sampleValue) ? sampleValue : 0, 0, 1);
  const safeZoom = clampWaveformVerticalZoom(verticalZoom);
  return safeSample * safeZoom >= 0.85;
}

export function computeAudioTrackRowHeightPx(
  trackType: TimelineTrack['type'],
  verticalZoom = 1,
  baseHeight = 38
): number {
  if (trackType !== 'audio') return baseHeight;
  const safeZoom = clampWaveformVerticalZoom(verticalZoom);
  if (safeZoom <= 1) return baseHeight;
  return Math.round(baseHeight + (safeZoom - 1) * 10);
}

export function classifyWaveformSampleLevel(
  sampleValue: number,
  verticalZoom = 1
): 'silence' | 'quiet' | 'normal' | 'hot' {
  const safeSample = clamp(Number.isFinite(sampleValue) ? sampleValue : 0, 0, 1);
  if (safeSample <= 0.025) return 'silence';
  if (isWaveformPeakHot(safeSample, verticalZoom)) return 'hot';
  if (safeSample <= 0.22) return 'quiet';
  return 'normal';
}

export function computeWaveformDetailBarHeightPct(
  sampleValue: number,
  verticalZoom = 1,
  boostQuietDetail = true
): number {
  const safeSample = clamp(Number.isFinite(sampleValue) ? sampleValue : 0, 0, 1);
  const safeZoom = clampWaveformVerticalZoom(verticalZoom);
  if (safeSample <= 0.025) {
    return 4;
  }
  if (boostQuietDetail && safeZoom > 1 && safeSample < 0.25) {
    // Nonlinear lift reveals subtle room tone & breath tails against pure silence
    const boosted = Math.pow(safeSample, 0.72) * 75 * safeZoom;
    return Math.round(clamp(boosted, 6, 96));
  }
  return computeWaveformBarHeightPct(safeSample, safeZoom);
}

export function formatWaveformGainDbLabel(verticalZoom = 1): string {
  const safeZoom = clampWaveformVerticalZoom(verticalZoom);
  const db = Math.round(20 * Math.log10(safeZoom));
  if (db === 0) return '0 dB';
  return `${db > 0 ? '+' : ''}${db} dB`;
}

export function canDeleteTrack(tracks: TimelineTrack[]): boolean {
  return tracks.length > 1;
}

export interface TrackDeletionSummary {
  trackId: string;
  trackLabel: string;
  clipCount: number;
  clipNames: string[];
  totalClipDurationSec: number;
}

export function getTrackDeletionSummary(
  track: TimelineTrack,
  clips: TimelineClip[]
): TrackDeletionSummary {
  const trackClips = clips.filter((c) => c.trackId === track.id);
  const totalClipDurationSec = Number(
    trackClips.reduce((sum, c) => sum + Math.max(0, c.duration), 0).toFixed(1)
  );
  return {
    trackId: track.id,
    trackLabel: track.label,
    clipCount: trackClips.length,
    clipNames: trackClips.map((c) => c.name),
    totalClipDurationSec,
  };
}

export function computeTimelineWheelDelta(params: {
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
  hasVerticalOverflow: boolean;
}): { scrollLeftDelta: number; scrollTopDelta: number } {
  const { deltaX, deltaY, shiftKey, hasVerticalOverflow } = params;
  if (Math.abs(deltaX) > Math.abs(deltaY)) {
    return { scrollLeftDelta: deltaX, scrollTopDelta: 0 };
  }
  if (shiftKey || !hasVerticalOverflow) {
    return { scrollLeftDelta: deltaY, scrollTopDelta: 0 };
  }
  return { scrollLeftDelta: 0, scrollTopDelta: deltaY };
}

export function computeTimelinePanOffset(params: {
  origScrollLeft: number;
  origScrollTop: number;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}): { scrollLeft: number; scrollTop: number } {
  return {
    scrollLeft: Math.max(0, Math.round(params.origScrollLeft - (params.currX - params.startX))),
    scrollTop: Math.max(0, Math.round(params.origScrollTop - (params.currY - params.startY))),
  };
}

export function computeZoomAnchoredScrollLeft(params: {
  prevZoom: number;
  nextZoom: number;
  playhead: number;
  currentScrollLeft: number;
  viewportWidth: number;
  nextContentWidth: number;
}): number {
  const { prevZoom, nextZoom, playhead, currentScrollLeft, viewportWidth, nextContentWidth } =
    params;
  const maxScroll = Math.max(0, nextContentWidth - viewportWidth);
  if (maxScroll <= 0 || viewportWidth <= 0 || prevZoom <= 0 || nextZoom <= 0) {
    return 0;
  }

  const prevPlayheadX = playhead * prevZoom;
  const playheadViewportX = prevPlayheadX - currentScrollLeft;

  let rawNextLeft: number;
  if (playheadViewportX >= -4 && playheadViewportX <= viewportWidth + 4) {
    rawNextLeft = playhead * nextZoom - playheadViewportX;
  } else {
    const centerTime = (currentScrollLeft + viewportWidth * 0.5) / prevZoom;
    rawNextLeft = centerTime * nextZoom - viewportWidth * 0.5;
  }

  return Math.round(clamp(rawNextLeft, 0, maxScroll));
}

export function computeFollowPlayheadScrollLeft(params: {
  playhead: number;
  zoomPxPerSec: number;
  currentScrollLeft: number;
  viewportWidth: number;
  contentWidth: number;
}): number {
  const { playhead, zoomPxPerSec, currentScrollLeft, viewportWidth, contentWidth } = params;
  const maxScroll = Math.max(0, contentWidth - viewportWidth);
  if (maxScroll <= 0 || viewportWidth <= 0 || zoomPxPerSec <= 0) {
    return 0;
  }

  const playheadX = playhead * zoomPxPerSec;
  const rightMargin = Math.min(48, viewportWidth * 0.14);
  const leftMargin = Math.min(24, viewportWidth * 0.08);

  if (playheadX > currentScrollLeft + viewportWidth - rightMargin) {
    return Math.round(clamp(playheadX - viewportWidth * 0.22, 0, maxScroll));
  }
  if (playheadX < currentScrollLeft + leftMargin) {
    return Math.round(clamp(playheadX - viewportWidth * 0.22, 0, maxScroll));
  }
  return Math.round(clamp(currentScrollLeft, 0, maxScroll));
}

export const DEFAULT_BLUR_REGION: BlurRegionConfig = {
  enabled: false,
  shape: 'rect',
  blurType: 'gaussian',
  x: 0.5,
  y: 0.5,
  width: 0.34,
  height: 0.28,
  intensity: 65,
  feather: 24,
};

const VALID_BLUR_TYPES = new Set(['gaussian', 'mosaic', 'box', 'radial', 'motion', 'frosted']);

export function clampBlurRegion(region: BlurRegionConfig): BlurRegionConfig {
  const width = Number(clamp(region.width, 0.06, 0.98).toFixed(3));
  const height = Number(clamp(region.height, 0.06, 0.98).toFixed(3));
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const blurType =
    region.blurType && VALID_BLUR_TYPES.has(region.blurType)
      ? region.blurType
      : 'gaussian';
  return {
    ...region,
    blurType,
    x: Number(clamp(region.x, halfW, 1 - halfW).toFixed(3)),
    y: Number(clamp(region.y, halfH, 1 - halfH).toFixed(3)),
    width,
    height,
    intensity: Math.round(clamp(region.intensity, 0, 100)),
    feather: Math.round(clamp(region.feather, 0, 100)),
  };
}

export type BlurRegionDragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function resizeBlurRegionFromHandle(
  orig: BlurRegionConfig,
  handle: BlurRegionDragHandle,
  dxNorm: number,
  dyNorm: number
): BlurRegionConfig {
  if (handle === 'move') {
    return clampBlurRegion({
      ...orig,
      x: orig.x + dxNorm,
      y: orig.y + dyNorm,
    });
  }

  let left = orig.x - orig.width * 0.5;
  let right = orig.x + orig.width * 0.5;
  let top = orig.y - orig.height * 0.5;
  let bottom = orig.y + orig.height * 0.5;
  const minSize = 0.06;

  if (handle.includes('w')) {
    left = clamp(left + dxNorm, 0, right - minSize);
  }
  if (handle.includes('e')) {
    right = clamp(right + dxNorm, left + minSize, 1);
  }
  if (handle.includes('n')) {
    top = clamp(top + dyNorm, 0, bottom - minSize);
  }
  if (handle.includes('s')) {
    bottom = clamp(bottom + dyNorm, top + minSize, 1);
  }

  return clampBlurRegion({
    ...orig,
    x: (left + right) * 0.5,
    y: (top + bottom) * 0.5,
    width: right - left,
    height: bottom - top,
  });
}

export function computePinchZoomPxPerSec(
  initialZoom: number,
  startDist: number,
  currDist: number,
  minZoom = 24,
  maxZoom = 180
): number {
  const safeStart = Math.max(8, startDist);
  const ratio = Math.max(0.25, currDist) / safeStart;
  return Math.round(clamp(initialZoom * ratio, minZoom, maxZoom));
}

export function classifyMultiFingerTapGesture(params: {
  maxTouches: number;
  durationMs: number;
  maxMovementPx: number;
}): 'undo' | 'redo' | null {
  const { maxTouches, durationMs, maxMovementPx } = params;
  if (durationMs > 360 || maxMovementPx > 22) {
    return null;
  }
  if (maxTouches === 2) return 'undo';
  if (maxTouches >= 3) return 'redo';
  return null;
}


