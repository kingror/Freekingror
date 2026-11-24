import type { BlurRegionConfig, BlurType } from '../types/editor';

export interface BlurTypeOption {
  id: BlurType;
  label: string;
  shortLabel: string;
  description: string;
}

export const BLUR_TYPE_OPTIONS: BlurTypeOption[] = [
  {
    id: 'gaussian',
    label: 'Gaussian',
    shortLabel: 'Gaussian',
    description: 'Smooth optical lens defocus for natural depth & privacy',
  },
  {
    id: 'mosaic',
    label: 'Mosaic Pixelate',
    shortLabel: 'Mosaic',
    description: 'Crisp broadcast censor blocks for faces, plates & text',
  },
  {
    id: 'box',
    label: 'Box Soft',
    shortLabel: 'Box',
    description: 'Uniform flat-kernel studio blur with even edge falloff',
  },
  {
    id: 'radial',
    label: 'Radial Zoom',
    shortLabel: 'Radial',
    description: 'Concentric zoom-burst blur centered inside the region',
  },
  {
    id: 'motion',
    label: 'Motion Streak',
    shortLabel: 'Motion',
    description: 'Directional shutter-sweep blur for kinetic privacy streaks',
  },
  {
    id: 'frosted',
    label: 'Frosted Glass',
    shortLabel: 'Frosted',
    description: 'Translucent matte glass diffusion with subtle sheen',
  },
];

const VALID_BLUR_TYPES = new Set<BlurType>(BLUR_TYPE_OPTIONS.map((o) => o.id));

function clampVal(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function resolveBlurType(raw?: string | null): BlurType {
  if (raw && VALID_BLUR_TYPES.has(raw as BlurType)) {
    return raw as BlurType;
  }
  return 'gaussian';
}

export function getBlurTypeMeta(blurType?: BlurType | null): BlurTypeOption {
  const resolved = resolveBlurType(blurType);
  return BLUR_TYPE_OPTIONS.find((o) => o.id === resolved) ?? BLUR_TYPE_OPTIONS[0];
}

export interface BlurMaskGeometry {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  left: number;
  top: number;
  blurPx: number;
  featherRatio: number;
  featherBlurPx: number;
  coreInsetPx: number;
  cornerRadiusPx: number;
  featherGuideInsetPct: number;
}

export function computeBlurMaskGeometry(
  region: BlurRegionConfig,
  canvasWidth: number,
  canvasHeight: number
): BlurMaskGeometry {
  const w = Math.max(16, canvasWidth);
  const h = Math.max(16, canvasHeight);
  const rx = clampVal(region.x, 0, 1) * w;
  const ry = clampVal(region.y, 0, 1) * h;
  const rw = Math.max(8, clampVal(region.width, 0.06, 0.98) * w);
  const rh = Math.max(8, clampVal(region.height, 0.06, 0.98) * h);
  const left = rx - rw * 0.5;
  const top = ry - rh * 0.5;
  const minDim = Math.min(rw, rh);

  const intensityRatio = clampVal(region.intensity, 0, 100) / 100;
  const featherRatio = clampVal(region.feather, 0, 100) / 100;
  const blurPx = Number(Math.max(1.5, intensityRatio * 38).toFixed(2));
  const featherBlurPx =
    featherRatio <= 0.01
      ? 0
      : Number(Math.max(1.5, minDim * (0.03 + featherRatio * 0.28)).toFixed(2));
  const coreInsetPx =
    featherRatio <= 0.01
      ? 0
      : Number(Math.min(minDim * 0.26, featherBlurPx * 0.52).toFixed(2));
  const cornerRadiusPx = Number((minDim * (0.03 + featherRatio * 0.16)).toFixed(2));
  const featherGuideInsetPct = Number((featherRatio * 24).toFixed(1));

  return {
    rx,
    ry,
    rw,
    rh,
    left,
    top,
    blurPx,
    featherRatio,
    featherBlurPx,
    coreInsetPx,
    cornerRadiusPx,
    featherGuideInsetPct,
  };
}

export function computeMosaicCellSize(
  intensity: number,
  canvasWidth: number,
  canvasHeight: number
): number {
  const minDim = Math.max(64, Math.min(canvasWidth, canvasHeight));
  const ratio = clampVal(intensity, 0, 100) / 100;
  return Math.max(4, Math.round(minDim * (0.008 + ratio * 0.055)));
}

export interface MotionTap {
  dx: number;
  dy: number;
  alpha: number;
}

export function computeMotionBlurTaps(
  intensity: number,
  canvasWidth: number
): MotionTap[] {
  const ratio = clampVal(intensity, 0, 100) / 100;
  const maxOffset = Math.max(2, ratio * Math.max(120, canvasWidth) * 0.045);
  const indices = [-3, -2, -1, 0, 1, 2, 3];
  const rawWeights = indices.map((i) => 4 - Math.abs(i));
  const totalWeight = rawWeights.reduce((acc, w) => acc + w, 0);

  return indices.map((idx, pos) => {
    const t = idx / 3;
    return {
      dx: Number((t * maxOffset).toFixed(2)),
      dy: Number((t * maxOffset * 0.22).toFixed(2)),
      alpha: Number((rawWeights[pos] / totalWeight).toFixed(4)),
    };
  });
}

export interface RadialTap {
  scale: number;
  alpha: number;
}

export function computeRadialBlurTaps(intensity: number): RadialTap[] {
  const ratio = clampVal(intensity, 0, 100) / 100;
  const maxExpand = 0.02 + ratio * 0.14;
  const steps = 6;
  const rawWeights: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    rawWeights.push(steps - i * 0.55);
  }
  const totalWeight = rawWeights.reduce((acc, w) => acc + w, 0);

  return rawWeights.map((w, i) => {
    const progress = i / (steps - 1);
    return {
      scale: Number((1 + progress * maxExpand).toFixed(4)),
      alpha: Number((w / totalWeight).toFixed(4)),
    };
  });
}
