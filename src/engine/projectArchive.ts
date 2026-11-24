import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { AspectRatio } from '../types/editor';
import type { SavedProjectRecord } from './projectStorage';

export const PROJECT_ARCHIVE_STORAGE_KEY = 'rorn.archived.projects.v1';

export interface ArchivedProjectRecord {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  progressPct: number;
  clipCount: number;
  thumbnailSrc?: string;
  archivedAt: number;
  originalBytes: number;
  zipBytes: number;
  zipFilename: string;
  zipBase64: string;
}

interface ArchiveManifest {
  app: 'RORN';
  formatVersion: 1;
  projectId: string;
  title: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  clipCount: number;
  archivedAt: number;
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

export function sanitizeArchiveFilename(title: string): string {
  const cleaned = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const stem = cleaned || 'rorn-project';
  return `${stem}.rorn.zip`;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function createProjectZipBytes(
  project: SavedProjectRecord,
  archivedAt: number = Date.now()
): { zipBytes: Uint8Array; originalBytes: number; filename: string } {
  const projectJson = JSON.stringify(project, null, 2);
  const manifest: ArchiveManifest = {
    app: 'RORN',
    formatVersion: 1,
    projectId: project.id,
    title: project.title,
    aspectRatio: project.aspectRatio,
    durationSec: project.durationSec,
    clipCount: project.clipCount,
    archivedAt,
  };
  const manifestJson = JSON.stringify(manifest, null, 2);
  const projectU8 = strToU8(projectJson);
  const manifestU8 = strToU8(manifestJson);

  const zipBytes = zipSync(
    {
      'project.json': projectU8,
      'manifest.json': manifestU8,
    },
    { level: 6 }
  );

  return {
    zipBytes,
    originalBytes: projectU8.byteLength + manifestU8.byteLength,
    filename: sanitizeArchiveFilename(project.title),
  };
}

export function parseProjectZipBytes(zipBytes: Uint8Array): SavedProjectRecord {
  if (!zipBytes || zipBytes.byteLength < 4) {
    throw new Error('Invalid or empty ZIP archive.');
  }
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    throw new Error('Could not decompress .zip archive (corrupted or unsupported file).');
  }

  const projectEntry = entries['project.json'];
  if (!projectEntry) {
    throw new Error('Archive does not contain a valid RORN project.json file.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(projectEntry));
  } catch {
    throw new Error('Archived project.json could not be parsed.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof (parsed as SavedProjectRecord).id !== 'string' ||
    typeof (parsed as SavedProjectRecord).title !== 'string' ||
    !Array.isArray((parsed as SavedProjectRecord).tracks) ||
    !Array.isArray((parsed as SavedProjectRecord).clips)
  ) {
    throw new Error('Archived project.json is missing required timeline fields.');
  }

  return parsed as SavedProjectRecord;
}

export function archiveProjectRecord(
  project: SavedProjectRecord,
  archivedAt: number = Date.now()
): ArchivedProjectRecord {
  const { zipBytes, originalBytes, filename } = createProjectZipBytes(project, archivedAt);
  return {
    id: project.id,
    title: project.title,
    aspectRatio: project.aspectRatio,
    durationSec: project.durationSec,
    progressPct: project.progressPct,
    clipCount: project.clipCount,
    thumbnailSrc: project.thumbnailSrc,
    archivedAt,
    originalBytes,
    zipBytes: zipBytes.byteLength,
    zipFilename: filename,
    zipBase64: uint8ToBase64(zipBytes),
  };
}

export function unarchiveProjectRecord(
  archived: ArchivedProjectRecord,
  restoredAt: number = Date.now()
): SavedProjectRecord {
  const zipBytes = base64ToUint8(archived.zipBase64);
  const parsed = parseProjectZipBytes(zipBytes);
  return {
    ...parsed,
    updatedAt: restoredAt,
  };
}

export function formatArchiveBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatArchiveSavings(
  originalBytes: number,
  zipBytes: number
): { ratioPct: number; label: string } {
  const safeOrig = Math.max(1, originalBytes);
  const safeZip = Math.max(0, zipBytes);
  const ratioPct = Math.max(0, Math.round((1 - safeZip / safeOrig) * 100));
  const zipSizeLabel = formatArchiveBytes(safeZip);
  const origSizeLabel = formatArchiveBytes(safeOrig);
  return {
    ratioPct,
    label:
      ratioPct > 0
        ? `${zipSizeLabel} ZIP · ${ratioPct}% smaller (${origSizeLabel})`
        : `${zipSizeLabel} ZIP`,
  };
}

export function loadArchivedProjects(): ArchivedProjectRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(PROJECT_ARCHIVE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...parsed].sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
  } catch {
    return [];
  }
}

export function saveArchivedProjects(records: ArchivedProjectRecord[]): ArchivedProjectRecord[] {
  const sorted = [...records].sort((a, b) => b.archivedAt - a.archivedAt);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(PROJECT_ARCHIVE_STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage quota issues cleanly
    }
  }
  return sorted;
}

export function upsertArchivedProject(
  record: ArchivedProjectRecord,
  currentList?: ArchivedProjectRecord[]
): ArchivedProjectRecord[] {
  const existing = currentList ?? loadArchivedProjects();
  const idx = existing.findIndex((item) => item.id === record.id);
  const next =
    idx >= 0
      ? existing.map((item) => (item.id === record.id ? record : item))
      : [record, ...existing];
  return saveArchivedProjects(next);
}

export function deleteArchivedProject(
  projectId: string,
  currentList?: ArchivedProjectRecord[]
): ArchivedProjectRecord[] {
  const existing = currentList ?? loadArchivedProjects();
  const next = existing.filter((item) => item.id !== projectId);
  return saveArchivedProjects(next);
}

export function triggerArchiveZipDownload(archived: ArchivedProjectRecord): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const bytes = base64ToUint8(archived.zipBase64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = archived.zipFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
