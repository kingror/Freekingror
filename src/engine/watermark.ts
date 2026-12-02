export const WATERMARK_UNLOCK_STORAGE_KEY = 'rorn_watermark_unlock_v1';
export const WATERMARK_SETTINGS_STORAGE_KEY = 'rorn_watermark_settings_v1';
export const WATERMARK_UNLOCK_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours per rewarded video ad

export type WatermarkCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface WatermarkSettings {
  corner: WatermarkCorner;
  opacity: number; // 10..100 percent
  customImageDataUrl: string | null;
  customImageName: string | null;
}

export const DEFAULT_WATERMARK_SETTINGS: WatermarkSettings = {
  corner: 'top-right',
  opacity: 92,
  customImageDataUrl: null,
  customImageName: null,
};

export interface WatermarkUnlockRecord {
  unlockedAt: number;
  watermarkEnabled: boolean;
  lastAdUnitId: string | null;
}

export interface WatermarkStatus {
  unlocked: boolean;
  watermarkEnabled: boolean;
  remainingMs: number;
  unlockedAt: number | null;
  lastAdUnitId: string | null;
}

export interface WatermarkLayout {
  corner: WatermarkCorner;
  x: number;
  y: number;
  boxW: number;
  boxH: number;
  padX: number;
  padY: number;
  innerPadX: number;
  radius: number;
  iconSize: number;
  gap: number;
  fontSize: number;
}

export interface DrawWatermarkOptions {
  corner?: WatermarkCorner;
  opacity?: number;
  customImage?: CanvasImageSource | null;
  customWidth?: number;
  customHeight?: number;
}

const VALID_CORNERS: readonly WatermarkCorner[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

let memoryStore: WatermarkUnlockRecord | null = null;
let memorySettingsStore: WatermarkSettings | null = null;

export function normalizeWatermarkCorner(corner: unknown): WatermarkCorner {
  if (typeof corner === 'string' && (VALID_CORNERS as readonly string[]).includes(corner)) {
    return corner as WatermarkCorner;
  }
  return DEFAULT_WATERMARK_SETTINGS.corner;
}

export function clampWatermarkOpacity(opacity: unknown): number {
  if (typeof opacity !== 'number' || !Number.isFinite(opacity)) {
    return DEFAULT_WATERMARK_SETTINGS.opacity;
  }
  return Math.round(Math.max(10, Math.min(100, opacity)));
}

function readSettingsRecord(): WatermarkSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(WATERMARK_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WatermarkSettings>;
        return {
          corner: normalizeWatermarkCorner(parsed.corner),
          opacity: clampWatermarkOpacity(parsed.opacity),
          customImageDataUrl:
            typeof parsed.customImageDataUrl === 'string' &&
            parsed.customImageDataUrl.startsWith('data:image/')
              ? parsed.customImageDataUrl
              : null,
          customImageName:
            typeof parsed.customImageName === 'string' && parsed.customImageName.trim().length > 0
              ? parsed.customImageName.trim()
              : null,
        };
      }
    }
  } catch {
    // Fallback to in-memory settings
  }
  return memorySettingsStore ? { ...memorySettingsStore } : { ...DEFAULT_WATERMARK_SETTINGS };
}

function writeSettingsRecord(settings: WatermarkSettings): WatermarkSettings {
  const normalized: WatermarkSettings = {
    corner: normalizeWatermarkCorner(settings.corner),
    opacity: clampWatermarkOpacity(settings.opacity),
    customImageDataUrl:
      typeof settings.customImageDataUrl === 'string' &&
      settings.customImageDataUrl.startsWith('data:image/')
        ? settings.customImageDataUrl
        : null,
    customImageName:
      settings.customImageDataUrl && typeof settings.customImageName === 'string'
        ? settings.customImageName.trim() || 'Custom Watermark'
        : null,
  };
  memorySettingsStore = normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WATERMARK_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return normalized;
}

export function getWatermarkSettings(): WatermarkSettings {
  return readSettingsRecord();
}

export function saveWatermarkSettings(patch: Partial<WatermarkSettings>): WatermarkSettings {
  const current = readSettingsRecord();
  return writeSettingsRecord({
    ...current,
    ...patch,
  });
}

export function resetCustomWatermarkImage(): WatermarkSettings {
  return saveWatermarkSettings({
    customImageDataUrl: null,
    customImageName: null,
  });
}

export function resetWatermarkSettingsForTests(): void {
  memorySettingsStore = { ...DEFAULT_WATERMARK_SETTINGS };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WATERMARK_SETTINGS_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

function readStorageRecord(): WatermarkUnlockRecord | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(WATERMARK_UNLOCK_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<WatermarkUnlockRecord>;
      if (typeof parsed.unlockedAt !== 'number' || !Number.isFinite(parsed.unlockedAt)) {
        return null;
      }
      return {
        unlockedAt: parsed.unlockedAt,
        watermarkEnabled: Boolean(parsed.watermarkEnabled),
        lastAdUnitId: typeof parsed.lastAdUnitId === 'string' ? parsed.lastAdUnitId : null,
      };
    }
  } catch {
    // Fallback to in-memory record if storage is unavailable
  }
  return memoryStore;
}

function writeStorageRecord(record: WatermarkUnlockRecord | null): void {
  memoryStore = record;
  try {
    if (typeof localStorage !== 'undefined') {
      if (!record) {
        localStorage.removeItem(WATERMARK_UNLOCK_STORAGE_KEY);
      } else {
        localStorage.setItem(WATERMARK_UNLOCK_STORAGE_KEY, JSON.stringify(record));
      }
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getWatermarkStatus(nowMs = Date.now()): WatermarkStatus {
  const record = readStorageRecord();
  if (!record) {
    return {
      unlocked: false,
      watermarkEnabled: true,
      remainingMs: 0,
      unlockedAt: null,
      lastAdUnitId: null,
    };
  }

  const elapsed = Math.max(0, nowMs - record.unlockedAt);
  if (elapsed >= WATERMARK_UNLOCK_DURATION_MS) {
    writeStorageRecord(null);
    return {
      unlocked: false,
      watermarkEnabled: true,
      remainingMs: 0,
      unlockedAt: null,
      lastAdUnitId: null,
    };
  }

  return {
    unlocked: true,
    watermarkEnabled: Boolean(record.watermarkEnabled),
    remainingMs: WATERMARK_UNLOCK_DURATION_MS - elapsed,
    unlockedAt: record.unlockedAt,
    lastAdUnitId: record.lastAdUnitId,
  };
}

export function unlockWatermarkRemovalViaAd(
  adUnitId: string,
  nowMs = Date.now()
): WatermarkStatus {
  const record: WatermarkUnlockRecord = {
    unlockedAt: nowMs,
    watermarkEnabled: false,
    lastAdUnitId: adUnitId,
  };
  writeStorageRecord(record);
  return getWatermarkStatus(nowMs);
}

export function setWatermarkEnabled(enabled: boolean, nowMs = Date.now()): WatermarkStatus {
  const status = getWatermarkStatus(nowMs);
  if (!status.unlocked || status.unlockedAt === null) {
    // Cannot hide watermark without completing a rewarded video ad first
    return {
      ...status,
      unlocked: false,
      watermarkEnabled: true,
    };
  }

  writeStorageRecord({
    unlockedAt: status.unlockedAt,
    watermarkEnabled: Boolean(enabled),
    lastAdUnitId: status.lastAdUnitId,
  });
  return getWatermarkStatus(nowMs);
}

export function resetWatermarkStatusForTests(): void {
  writeStorageRecord(null);
}

export function formatWatermarkUnlockRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return 'Expired';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `${mins}m left`;
  if (mins === 0) return `${hours}h left`;
  return `${hours}h ${mins}m left`;
}

function positionCornerBox(
  safeW: number,
  safeH: number,
  boxW: number,
  boxH: number,
  padX: number,
  padY: number,
  corner: WatermarkCorner
): { x: number; y: number } {
  const isRight = corner === 'top-right' || corner === 'bottom-right';
  const isBottom = corner === 'bottom-left' || corner === 'bottom-right';
  const x = isRight ? Math.max(padX, safeW - padX - boxW) : padX;
  const y = isBottom ? Math.max(padY, safeH - padY - boxH) : padY;
  return { x, y };
}

export function computeWatermarkLayout(
  width: number,
  height: number,
  corner: WatermarkCorner = 'top-right',
  customWidth?: number,
  customHeight?: number
): WatermarkLayout {
  const safeCorner = normalizeWatermarkCorner(corner);
  const safeW = Math.max(160, width);
  const safeH = Math.max(160, height);
  const shortSide = Math.min(safeW, safeH);
  // Crisp, clearly legible studio scaling across 480p previews up to 4K exports
  const scale = Math.max(0.85, Math.min(2.8, shortSide / 480));

  const padX = Math.round(Math.max(12, safeW * 0.026));
  const padY = Math.round(Math.max(12, safeH * 0.028));
  const baseBoxH = Math.round(Math.max(30, 36 * scale));
  const iconSize = Math.round(Math.max(18, 22 * scale));
  const fontSize = Math.round(Math.max(12, 14.5 * scale));
  const gap = Math.round(Math.max(6, 8 * scale));
  const innerPadX = Math.round(Math.max(9, 11 * scale));
  const radius = Math.round(Math.max(6, baseBoxH * 0.24));

  let boxW: number;
  let boxH: number;

  if (customWidth && customHeight && customWidth > 0 && customHeight > 0) {
    const aspect = customWidth / customHeight;
    const maxCustomW = Math.round(safeW * 0.26);
    const maxCustomH = Math.round(Math.max(36, Math.min(safeH * 0.16, baseBoxH * 1.45)));
    boxH = maxCustomH;
    boxW = Math.round(boxH * aspect);
    if (boxW > maxCustomW) {
      boxW = maxCustomW;
      boxH = Math.max(20, Math.round(boxW / aspect));
    }
  } else {
    boxH = baseBoxH;
    const approxTextW = Math.ceil(fontSize * 8.1);
    const maxAllowedW = Math.round(safeW * 0.56);
    boxW = Math.min(maxAllowedW, Math.round(innerPadX * 2 + iconSize + gap + approxTextW));
  }

  const { x, y } = positionCornerBox(safeW, safeH, boxW, boxH, padX, padY, safeCorner);

  return {
    corner: safeCorner,
    x,
    y,
    boxW,
    boxH,
    padX,
    padY,
    innerPadX,
    radius,
    iconSize,
    gap,
    fontSize,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const clampedR = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, clampedR);
    return;
  }
  ctx.moveTo(x + clampedR, y);
  ctx.lineTo(x + w - clampedR, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + clampedR);
  ctx.lineTo(x + w, y + h - clampedR);
  ctx.quadraticCurveTo(x + w, y + h, x + w - clampedR, y + h);
  ctx.lineTo(x + clampedR, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - clampedR);
  ctx.lineTo(x, y + clampedR);
  ctx.quadraticCurveTo(x, y, x + clampedR, y);
  ctx.closePath();
}

export async function prepareCustomWatermarkDataUrl(
  file: File
): Promise<{ dataUrl: string; fileName: string }> {
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|svg|gif)$/i.test(file.name)) {
    throw new Error('Please choose a valid PNG, JPEG, WebP, or SVG image file.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataUrl: rawDataUrl, fileName: file.name };
  }

  // Normalize & downscale large uploads to <= 360px PNG so localStorage stays lightweight and transparency is kept
  return new Promise<{ dataUrl: string; fileName: string }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const nw = img.naturalWidth || 160;
      const nh = img.naturalHeight || 160;
      const maxEdge = 360;
      const scale = Math.min(1, maxEdge / Math.max(nw, nh));
      const outW = Math.max(16, Math.round(nw * scale));
      const outH = Math.max(16, Math.round(nh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawDataUrl, fileName: file.name });
        return;
      }
      ctx.clearRect(0, 0, outW, outH);
      ctx.drawImage(img, 0, 0, outW, outH);
      try {
        const compressedPng = canvas.toDataURL('image/png');
        resolve({
          dataUrl: compressedPng,
          fileName: file.name || 'custom-watermark.png',
        });
      } catch {
        resolve({ dataUrl: rawDataUrl, fileName: file.name });
      }
    };
    img.onerror = () => reject(new Error('Unable to decode image file. Try PNG, JPEG, or WebP.'));
    img.src = rawDataUrl;
  });
}

export function drawRornStudioWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: DrawWatermarkOptions = {}
): void {
  const corner = normalizeWatermarkCorner(options.corner);
  const alpha = clampWatermarkOpacity(options.opacity) / 100;
  const customImg = options.customImage ?? null;
  const customW = options.customWidth ?? 0;
  const customH = options.customHeight ?? 0;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha;
  ctx.filter = 'none';

  // Custom user-uploaded watermark image path
  if (customImg && customW > 0 && customH > 0) {
    const layout = computeWatermarkLayout(width, height, corner, customW, customH);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = Math.max(4, layout.boxH * 0.14);
    ctx.shadowOffsetY = 1;
    drawRoundedRectPath(ctx, layout.x, layout.y, layout.boxW, layout.boxH, Math.min(10, layout.radius));
    ctx.clip();
    ctx.drawImage(customImg, layout.x, layout.y, layout.boxW, layout.boxH);
    ctx.restore();
    return;
  }

  // Default RORN STUDIO watermark badge
  const layout = computeWatermarkLayout(width, height, corner);
  const fontPrefix = `800 ${layout.fontSize}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const fontSuffix = `700 ${layout.fontSize}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

  // Measure exact brand wordmark widths so the container always fits crisply
  ctx.font = fontPrefix;
  const rornWidth = ctx.measureText('RORN').width;
  const spaceWidth = Math.max(4, layout.fontSize * 0.34);
  ctx.font = fontSuffix;
  const studioWidth = ctx.measureText('STUDIO').width;
  const totalTextW = rornWidth + spaceWidth + studioWidth;

  const boxW = Math.max(
    layout.boxW,
    Math.ceil(layout.innerPadX * 2 + layout.iconSize + layout.gap + totalTextW + 4)
  );
  const boxH = layout.boxH;
  const { x, y } = positionCornerBox(width, height, boxW, boxH, layout.padX, layout.padY, corner);

  // High-contrast studio plate with subtle cyan rim highlight so it stays clear on any footage
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = Math.max(6, boxH * 0.25);
  ctx.shadowOffsetY = 2;
  const plateGrad = ctx.createLinearGradient(x, y, x + boxW, y + boxH);
  plateGrad.addColorStop(0, 'rgba(9, 14, 26, 0.88)');
  plateGrad.addColorStop(1, 'rgba(15, 23, 42, 0.84)');
  ctx.fillStyle = plateGrad;
  drawRoundedRectPath(ctx, x, y, boxW, boxH, layout.radius);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.lineWidth = Math.max(1.25, boxH * 0.042);
  drawRoundedRectPath(ctx, x, y, boxW, boxH, layout.radius);
  ctx.stroke();

  // Mini RORN geometric monogram badge
  const iconX = x + layout.innerPadX;
  const iconY = y + (boxH - layout.iconSize) * 0.5;
  const iconR = Math.max(3, layout.iconSize * 0.24);

  const badgeGrad = ctx.createLinearGradient(
    iconX,
    iconY,
    iconX + layout.iconSize,
    iconY + layout.iconSize
  );
  badgeGrad.addColorStop(0, '#0f172a');
  badgeGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = badgeGrad;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.88)';
  ctx.lineWidth = Math.max(1.1, layout.iconSize * 0.07);
  drawRoundedRectPath(ctx, iconX, iconY, layout.iconSize, layout.iconSize, iconR);
  ctx.fill();
  ctx.stroke();

  // Crisp geometric "R" vector mark matching RornLogo.tsx
  const ix = iconX;
  const iy = iconY;
  const s = layout.iconSize;
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = Math.max(1.4, s * 0.13);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ix + s * 0.3, iy + s * 0.76);
  ctx.lineTo(ix + s * 0.3, iy + s * 0.24);
  ctx.lineTo(ix + s * 0.58, iy + s * 0.24);
  ctx.quadraticCurveTo(ix + s * 0.76, iy + s * 0.24, ix + s * 0.76, iy + s * 0.41);
  ctx.quadraticCurveTo(ix + s * 0.76, iy + s * 0.56, ix + s * 0.56, iy + s * 0.56);
  ctx.lineTo(ix + s * 0.3, iy + s * 0.56);
  ctx.stroke();

  // Cyan kick leg on the R mark
  ctx.strokeStyle = '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(ix + s * 0.52, iy + s * 0.56);
  ctx.lineTo(ix + s * 0.76, iy + s * 0.78);
  ctx.stroke();

  // Brand wordmark: "RORN" (white) + "STUDIO" (cyan)
  const textX = iconX + layout.iconSize + layout.gap;
  const textY = y + boxH * 0.5 + layout.fontSize * 0.04;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = Math.max(2, layout.fontSize * 0.25);

  ctx.font = fontPrefix;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('RORN', textX, textY);

  ctx.font = fontSuffix;
  ctx.fillStyle = '#38BDF8';
  ctx.fillText('STUDIO', textX + rornWidth + spaceWidth, textY);

  ctx.restore();
}
