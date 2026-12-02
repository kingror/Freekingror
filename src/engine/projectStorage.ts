import type {
  AspectRatio,
  ClipGroup,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
} from '../types/editor';
import {
  INITIAL_TRACKS,
  SAMPLE_IMAGES,
  createInitialClips,
} from './sampleProject';
import { getProjectDuration } from './timelineMath';

export const PROJECTS_STORAGE_KEY = 'rorn.projects.v1';
export const AUTO_SAVE_SNAPSHOTS_KEY = 'rorn.autosave.snapshots.v1';
export const AUTO_SAVE_INTERVAL_MS = 30_000;
export const MAX_AUTO_SAVE_SNAPSHOTS = 12;

export interface SavedProjectRecord {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  groups?: ClipGroup[];
  markers: TimelineMarker[];
  playhead: number;
  durationSec: number;
  progressPct: number;
  createdAt: number;
  updatedAt: number;
  thumbnailSrc?: string;
  clipCount: number;
  exportedCount: number;
  watermarkRemoved?: boolean;
  watermarkAdUnlocked?: boolean;
}

export interface AutoSaveSnapshotRecord {
  id: string;
  projectId: string;
  title: string;
  aspectRatio: AspectRatio;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  groups: ClipGroup[];
  markers: TimelineMarker[];
  playhead: number;
  durationSec: number;
  savedAt: number;
  reason: 'periodic-30s' | 'manual';
  watermarkRemoved?: boolean;
  watermarkAdUnlocked?: boolean;
}

export function computeProjectProgress(params: {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  playhead: number;
  exportedCount?: number;
}): number {
  const { clips, exportedCount = 0 } = params;
  if (clips.length === 0) {
    return 10;
  }

  let score = 25; // Has clips on timeline
  const hasAudio = clips.some((c) => c.kind === 'audio');
  const hasVisual = clips.some((c) => c.kind === 'video' || c.kind === 'image');
  const hasOverlayOrText = clips.some((c) => c.kind === 'text' || c.trackId === 'track_v2');

  if (clips.length >= 2 || (hasAudio && hasVisual)) {
    score += 20;
  }
  if (hasOverlayOrText) {
    score += 10;
  }

  const hasColorOrVfx = clips.some(
    (c) =>
      c.colorGrade.lutId !== 'none' ||
      c.colorGrade.contrast !== 0 ||
      c.colorGrade.vignette > 0 ||
      c.chromaKey.enabled ||
      Object.values(c.vfx ?? {}).some((v) => v > 0)
  );
  if (hasColorOrVfx) {
    score += 15;
  }

  const hasMotionOrTransitions = clips.some(
    (c) =>
      c.keyframes.length > 0 ||
      (c.audioKeyframes?.length ?? 0) > 0 ||
      c.transitionIn.type !== 'none'
  );
  if (hasMotionOrTransitions) {
    score += 15;
  }

  const duration = getProjectDuration(clips);
  if (duration >= 4) {
    score += 5;
  }

  if (exportedCount > 0) {
    score += 10;
  }

  return Math.min(100, Math.max(10, score));
}

export function formatProjectDateTime(timestampMs: number): string {
  try {
    const d = new Date(timestampMs);
    const datePart = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return 'Just now';
  }
}

export function createSeedDemoProject(nowMs: number = Date.now()): SavedProjectRecord {
  const tracks = INITIAL_TRACKS.map((t) => ({ ...t }));
  const clips = createInitialClips();
  const markers: TimelineMarker[] = [
    { id: 'mk_intro', time: 0, label: 'Intro', color: '#22d3ee' },
    { id: 'mk_drop', time: 5.5, label: 'Scene Cut', color: '#22d3ee' },
  ];
  const durationSec = Number(getProjectDuration(clips).toFixed(1));
  return {
    id: 'proj_golden_horizon',
    title: 'Golden Horizon Reel',
    aspectRatio: '16:9',
    tracks,
    clips,
    markers,
    playhead: 1.2,
    durationSec,
    progressPct: computeProjectProgress({ clips, tracks, playhead: 1.2, exportedCount: 0 }),
    createdAt: nowMs - 1000 * 60 * 42,
    updatedAt: nowMs - 1000 * 60 * 12,
    thumbnailSrc: SAMPLE_IMAGES.mountain,
    clipCount: clips.length,
    exportedCount: 0,
  };
}

export function createNewBlankProjectRecord(
  existingProjects: SavedProjectRecord[],
  nowMs: number = Date.now()
): SavedProjectRecord {
  const nextNumber = existingProjects.length + 1;
  const tracks = INITIAL_TRACKS.map((t) => ({ ...t }));
  return {
    id: `proj_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    title: `Untitled Project ${nextNumber}`,
    aspectRatio: '16:9',
    tracks,
    clips: [],
    markers: [],
    playhead: 0,
    durationSec: 0,
    progressPct: 10,
    createdAt: nowMs,
    updatedAt: nowMs,
    thumbnailSrc: undefined,
    clipCount: 0,
    exportedCount: 0,
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSavedProjects(): SavedProjectRecord[] {
  const storage = getSafeStorage();
  if (!storage) {
    return [createSeedDemoProject()];
  }
  try {
    const raw = storage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) {
      const seeded = [createSeedDemoProject()];
      storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      const seeded = [createSeedDemoProject()];
      storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return [...parsed].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [createSeedDemoProject()];
  }
}

export function saveAllProjects(projects: SavedProjectRecord[]): SavedProjectRecord[] {
  const sorted = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return sorted;
}

export function upsertSavedProject(
  record: SavedProjectRecord,
  currentList?: SavedProjectRecord[]
): SavedProjectRecord[] {
  const existing = currentList ?? loadSavedProjects();
  const idx = existing.findIndex((p) => p.id === record.id);
  const next =
    idx >= 0
      ? existing.map((p) => (p.id === record.id ? record : p))
      : [record, ...existing];
  return saveAllProjects(next);
}

export function deleteSavedProject(
  projectId: string,
  currentList?: SavedProjectRecord[]
): SavedProjectRecord[] {
  const existing = currentList ?? loadSavedProjects();
  const next = existing.filter((p) => p.id !== projectId);
  return saveAllProjects(next);
}

export function computeThumbnailDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxWidth = 320
): { width: number; height: number } {
  const sw = Math.max(1, Math.round(Number.isFinite(sourceWidth) ? sourceWidth : 16));
  const sh = Math.max(1, Math.round(Number.isFinite(sourceHeight) ? sourceHeight : 9));
  const limit = Math.max(64, Math.round(maxWidth));
  if (sw <= limit) {
    return { width: sw, height: sh };
  }
  const scale = limit / sw;
  return {
    width: limit,
    height: Math.max(1, Math.round(sh * scale)),
  };
}

export function captureCanvasThumbnailDataUrl(
  sourceCanvas: HTMLCanvasElement | null | undefined,
  maxWidth = 320,
  quality = 0.74
): string | undefined {
  if (!sourceCanvas || typeof document === 'undefined') return undefined;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (!sw || !sh) return undefined;

  try {
    const { width, height } = computeThumbnailDimensions(sw, sh, maxWidth);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = width;
    thumbCanvas.height = height;
    const ctx = thumbCanvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
    const dataUrl = thumbCanvas.toDataURL('image/jpeg', quality);
    return dataUrl.startsWith('data:image/') ? dataUrl : undefined;
  } catch {
    return undefined;
  }
}

export function loadAutoSaveSnapshots(projectId?: string): AutoSaveSnapshotRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(AUTO_SAVE_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const sorted = [...parsed].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
    return projectId ? sorted.filter((s) => s.projectId === projectId) : sorted;
  } catch {
    return [];
  }
}

export function savePeriodicAutoSaveSnapshot(params: {
  projectId: string;
  title: string;
  aspectRatio: AspectRatio;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  groups?: ClipGroup[];
  markers: TimelineMarker[];
  playhead: number;
  savedAt?: number;
  reason?: 'periodic-30s' | 'manual';
  watermarkRemoved?: boolean;
  watermarkAdUnlocked?: boolean;
}): AutoSaveSnapshotRecord[] {
  const savedAt = params.savedAt ?? Date.now();
  const snapshot: AutoSaveSnapshotRecord = {
    id: `snap_${savedAt.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    projectId: params.projectId,
    title: params.title.trim() || 'Untitled Project',
    aspectRatio: params.aspectRatio,
    tracks: params.tracks,
    clips: params.clips,
    groups: params.groups ?? [],
    markers: params.markers,
    playhead: params.playhead,
    durationSec: Number(getProjectDuration(params.clips).toFixed(1)),
    savedAt,
    reason: params.reason ?? 'periodic-30s',
    watermarkRemoved: params.watermarkRemoved,
    watermarkAdUnlocked: params.watermarkAdUnlocked,
  };

  const existing = loadAutoSaveSnapshots();
  const next = [snapshot, ...existing].slice(0, MAX_AUTO_SAVE_SNAPSHOTS);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(AUTO_SAVE_SNAPSHOTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota exceeded gracefully
    }
  }
  return next;
}

export function clearAutoSaveSnapshots(projectId?: string): AutoSaveSnapshotRecord[] {
  const remaining = projectId
    ? loadAutoSaveSnapshots().filter((s) => s.projectId !== projectId)
    : [];
  const storage = getSafeStorage();
  if (storage) {
    try {
      if (remaining.length === 0) {
        storage.removeItem(AUTO_SAVE_SNAPSHOTS_KEY);
      } else {
        storage.setItem(AUTO_SAVE_SNAPSHOTS_KEY, JSON.stringify(remaining));
      }
    } catch {
      // Ignore storage errors
    }
  }
  return remaining;
}


