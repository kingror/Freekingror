import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUR_TYPE_OPTIONS,
  computeBlurMaskGeometry,
  computeMosaicCellSize,
  computeMotionBlurTaps,
  computeRadialBlurTaps,
  getBlurTypeMeta,
  resolveBlurType,
} from './blurEngine';
import { DEFAULT_BLUR_REGION, clampBlurRegion } from './timelineMath';

test('BLUR_TYPE_OPTIONS provides Gaussian, Mosaic, Box, Radial, Motion, and Frosted types', () => {
  const ids = BLUR_TYPE_OPTIONS.map((o) => o.id);
  assert.deepEqual(ids, ['gaussian', 'mosaic', 'box', 'radial', 'motion', 'frosted']);
  assert.equal(resolveBlurType('mosaic'), 'mosaic');
  assert.equal(resolveBlurType('unknown-value'), 'gaussian');
  assert.equal(resolveBlurType(undefined), 'gaussian');
  assert.equal(getBlurTypeMeta('frosted').shortLabel, 'Frosted');
});

test('computeBlurMaskGeometry produces zero feather blur at 0% and proportional soft edge + core inset up to 100%', () => {
  const hard = computeBlurMaskGeometry(
    { ...DEFAULT_BLUR_REGION, enabled: true, feather: 0, intensity: 80 },
    1280,
    720
  );
  assert.equal(hard.featherBlurPx, 0);
  assert.equal(hard.coreInsetPx, 0);
  assert.equal(hard.featherGuideInsetPct, 0);

  const soft = computeBlurMaskGeometry(
    { ...DEFAULT_BLUR_REGION, enabled: true, feather: 85, intensity: 80 },
    1280,
    720
  );
  assert.ok(soft.featherBlurPx > 25, 'high feather should generate generous soft edge radius');
  assert.ok(soft.coreInsetPx > 0 && soft.coreInsetPx < soft.rh * 0.5);
  assert.ok(soft.featherGuideInsetPct > 15 && soft.featherGuideInsetPct <= 24);
  assert.ok(soft.blurPx > 25);
});

test('computeMosaicCellSize scales block size monotonically with intensity and resolution', () => {
  const low = computeMosaicCellSize(15, 1280, 720);
  const high = computeMosaicCellSize(90, 1280, 720);
  assert.ok(low >= 4);
  assert.ok(high > low * 2, 'higher mosaic intensity should produce larger pixel blocks');
});

test('computeMotionBlurTaps and computeRadialBlurTaps produce symmetric/normalized weights', () => {
  const motionTaps = computeMotionBlurTaps(75, 1280);
  assert.equal(motionTaps.length, 7);
  const motionAlphaSum = motionTaps.reduce((s, t) => s + t.alpha, 0);
  assert.ok(Math.abs(motionAlphaSum - 1) < 0.01);
  assert.equal(motionTaps[3].dx, 0);
  assert.ok(motionTaps[0].dx < 0 && motionTaps[6].dx > 0);

  const radialTaps = computeRadialBlurTaps(80);
  assert.equal(radialTaps.length, 6);
  const radialAlphaSum = radialTaps.reduce((s, t) => s + t.alpha, 0);
  assert.ok(Math.abs(radialAlphaSum - 1) < 0.01);
  assert.equal(radialTaps[0].scale, 1);
  assert.ok(radialTaps[5].scale > 1.1);
});

test('clampBlurRegion normalizes blurType and clamps feather up to 100%', () => {
  const clamped = clampBlurRegion({
    ...DEFAULT_BLUR_REGION,
    enabled: true,
    blurType: 'radial',
    feather: 145,
    intensity: -12,
  });
  assert.equal(clamped.blurType, 'radial');
  assert.equal(clamped.feather, 100);
  assert.equal(clamped.intensity, 0);
});
