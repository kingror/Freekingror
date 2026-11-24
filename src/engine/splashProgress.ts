export const SPLASH_DURATION_MS = 1800;
export const SPLASH_EXIT_FADE_MS = 320;
export const APP_DISPLAY_NAME = 'RORN';
export const APP_PACKAGE_NAME = 'com.rorn.pro';

/**
 * Computes an integer loading percentage in [1, 100] from elapsed milliseconds.
 * Uses an ease-out-cubic curve so progress starts briskly at 1% and finishes cleanly at 100%.
 */
export function computeSplashProgress(
  elapsedMs: number,
  durationMs: number = SPLASH_DURATION_MS
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0 || durationMs <= 0) {
    return 1;
  }
  if (elapsedMs >= durationMs) {
    return 100;
  }
  const t = Math.min(1, Math.max(0, elapsedMs / durationMs));
  // Smooth ease-out-quad/cubic blend, strictly monotonic from 1 to 100
  const eased = 1 - Math.pow(1 - t, 2.2);
  const pct = Math.round(1 + eased * 99);
  return Math.min(100, Math.max(1, pct));
}

export function getSplashStageLabel(progress: number): string {
  if (progress < 25) return 'Booting RORN Core';
  if (progress < 55) return 'Loading Timeline & Color Engine';
  if (progress < 85) return 'Calibrating Audio Mixer & Scopes';
  if (progress < 100) return 'Preparing Studio Workspace';
  return 'Ready';
}

export function shouldSkipSplashFromSearch(search: string): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

export type SplashPhaseStatus = 'done' | 'active' | 'pending';

export interface SplashBootPhase {
  id: 'core' | 'media' | 'color' | 'audio';
  label: string;
  status: SplashPhaseStatus;
}

const PHASE_THRESHOLDS: ReadonlyArray<{
  id: SplashBootPhase['id'];
  label: string;
  startAt: number;
  doneAt: number;
}> = [
  { id: 'core', label: 'Core', startAt: 0, doneAt: 25 },
  { id: 'media', label: 'Media', startAt: 25, doneAt: 60 },
  { id: 'color', label: 'Type & Color', startAt: 60, doneAt: 88 },
  { id: 'audio', label: 'Audio', startAt: 88, doneAt: 100 },
];

/**
 * Maps real boot progress [1..100] into 4 deterministic pipeline phases.
 */
export function getSplashBootPhases(progress: number): SplashBootPhase[] {
  const pct = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 1;
  return PHASE_THRESHOLDS.map((phase) => {
    let status: SplashPhaseStatus = 'pending';
    if (pct >= phase.doneAt) {
      status = 'done';
    } else if (pct >= phase.startAt) {
      status = 'active';
    }
    return {
      id: phase.id,
      label: phase.label,
      status,
    };
  });
}

/**
 * Formats elapsed boot milliseconds as SMPTE-style HH:MM:SS:FF timecode.
 */
export function formatSplashTimecode(elapsedMs: number, fps: number = 30): string {
  const safeMs = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const safeFps = Number.isFinite(fps) && fps > 0 ? Math.round(fps) : 30;
  const totalFrames = Math.floor((safeMs / 1000) * safeFps);
  const frames = totalFrames % safeFps;
  const totalSeconds = Math.floor(totalFrames / safeFps);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60) % 100;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

/**
 * Generates a balanced, symmetrical studio waveform profile in [0.22, 1.0].
 */
export function getSplashWaveformProfile(barCount: number = 28): number[] {
  const count = Math.max(4, Math.min(64, Math.round(barCount)));
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const norm = count > 1 ? i / (count - 1) : 0.5;
    const envelope = Math.sin(norm * Math.PI);
    const harmonic = 0.5 + 0.5 * Math.cos(i * 1.45);
    const height = 0.22 + (0.48 * envelope + 0.3 * harmonic);
    bars.push(Number(Math.min(1, Math.max(0.22, height)).toFixed(3)));
  }
  return bars;
}

export interface SplashPreviewClip {
  id: string;
  label: string;
  startPct: number;
  widthPct: number;
  tone: 'cyan' | 'sky' | 'indigo';
  active: boolean;
  completed: boolean;
}

export interface SplashPreviewTrack {
  id: 'V2' | 'V1' | 'A1';
  clips: SplashPreviewClip[];
}

const PREVIEW_TRACK_BLUEPRINT: ReadonlyArray<{
  id: 'V2' | 'V1' | 'A1';
  clips: ReadonlyArray<{
    id: string;
    label: string;
    startPct: number;
    widthPct: number;
    tone: 'cyan' | 'sky' | 'indigo';
  }>;
}> = [
  {
    id: 'V2',
    clips: [
      { id: 'v2-lut', label: 'Grade LUT', startPct: 14, widthPct: 28, tone: 'indigo' },
      { id: 'v2-scopes', label: 'HDR Scopes', startPct: 56, widthPct: 32, tone: 'cyan' },
    ],
  },
  {
    id: 'V1',
    clips: [
      { id: 'v1-a', label: 'Alpine 4K', startPct: 2, widthPct: 45, tone: 'sky' },
      { id: 'v1-b', label: 'Cinema Plate', startPct: 50, widthPct: 48, tone: 'cyan' },
    ],
  },
  {
    id: 'A1',
    clips: [
      { id: 'a1-mix', label: 'Master Score', startPct: 4, widthPct: 92, tone: 'indigo' },
    ],
  },
];

/**
 * Computes active/completed states for the miniature timeline tracks inside SplashScreen.
 */
export function getSplashTimelinePreviewTracks(progress: number): SplashPreviewTrack[] {
  const pct = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 1;
  return PREVIEW_TRACK_BLUEPRINT.map((track) => ({
    id: track.id,
    clips: track.clips.map((clip) => ({
      ...clip,
      active: pct >= clip.startPct,
      completed: pct >= clip.startPct + clip.widthPct,
    })),
  }));
}
