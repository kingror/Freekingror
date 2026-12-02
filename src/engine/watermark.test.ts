import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WATERMARK_SETTINGS,
  WATERMARK_UNLOCK_DURATION_MS,
  clampWatermarkOpacity,
  computeWatermarkLayout,
  formatWatermarkUnlockRemaining,
  getWatermarkSettings,
  getWatermarkStatus,
  normalizeWatermarkCorner,
  resetCustomWatermarkImage,
  resetWatermarkSettingsForTests,
  resetWatermarkStatusForTests,
  saveWatermarkSettings,
  setWatermarkEnabled,
  unlockWatermarkRemovalViaAd,
} from './watermark';

test('computeWatermarkLayout keeps RORN STUDIO logo in any selected corner safe area', () => {
  const tl = computeWatermarkLayout(1920, 1080, 'top-left');
  assert.equal(tl.corner, 'top-left');
  assert.ok(tl.x >= 12 && tl.x <= 80);
  assert.ok(tl.y >= 12 && tl.y <= 80);

  const tr = computeWatermarkLayout(1920, 1080, 'top-right');
  assert.equal(tr.corner, 'top-right');
  assert.ok(tr.x > 1920 * 0.7);
  assert.ok(tr.y >= 12 && tr.y <= 80);
  assert.ok(tr.x + tr.boxW < 1920);

  const bl = computeWatermarkLayout(1080, 1920, 'bottom-left');
  assert.equal(bl.corner, 'bottom-left');
  assert.ok(bl.x >= 12 && bl.x <= 60);
  assert.ok(bl.y > 1920 * 0.85);
  assert.ok(bl.y + bl.boxH < 1920);

  const br = computeWatermarkLayout(960, 540, 'bottom-right');
  assert.equal(br.corner, 'bottom-right');
  assert.ok(br.x > 960 * 0.65);
  assert.ok(br.y > 540 * 0.8);
  assert.ok(br.x + br.boxW < 960);
  assert.ok(br.y + br.boxH < 540);
  assert.ok(br.fontSize >= 12);
  assert.ok(br.boxH >= 30);
});

test('computeWatermarkLayout scales custom uploaded image proportionally inside corner bounds', () => {
  const wide = computeWatermarkLayout(1280, 720, 'bottom-right', 400, 100);
  assert.ok(wide.boxW <= Math.round(1280 * 0.26));
  assert.ok(wide.boxH >= 20);
  assert.ok(wide.x + wide.boxW < 1280);
  assert.ok(wide.y + wide.boxH < 720);

  const square = computeWatermarkLayout(1080, 1920, 'top-left', 256, 256);
  assert.equal(square.boxW, square.boxH);
  assert.equal(square.x, square.padX);
  assert.equal(square.y, square.padY);
});

test('watermark opacity and corner validation clamp safely', () => {
  assert.equal(clampWatermarkOpacity(5), 10);
  assert.equal(clampWatermarkOpacity(150), 100);
  assert.equal(clampWatermarkOpacity(47.6), 48);
  assert.equal(clampWatermarkOpacity(Number.NaN), DEFAULT_WATERMARK_SETTINGS.opacity);

  assert.equal(normalizeWatermarkCorner('bottom-left'), 'bottom-left');
  assert.equal(normalizeWatermarkCorner('center'), 'top-right');
});

test('watermark settings persist corner, opacity, and custom image with clean reset', () => {
  resetWatermarkSettingsForTests();
  const initial = getWatermarkSettings();
  assert.equal(initial.corner, 'top-right');
  assert.equal(initial.opacity, 92);
  assert.equal(initial.customImageDataUrl, null);

  const updated = saveWatermarkSettings({
    corner: 'bottom-left',
    opacity: 45,
    customImageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ',
    customImageName: 'brand-mark.png',
  });
  assert.equal(updated.corner, 'bottom-left');
  assert.equal(updated.opacity, 45);
  assert.ok(updated.customImageDataUrl?.startsWith('data:image/png'));
  assert.equal(updated.customImageName, 'brand-mark.png');

  const reset = resetCustomWatermarkImage();
  assert.equal(reset.corner, 'bottom-left');
  assert.equal(reset.opacity, 45);
  assert.equal(reset.customImageDataUrl, null);
  assert.equal(reset.customImageName, null);
});

test('watermark is enabled by default and cannot be removed without watching a video ad', () => {
  resetWatermarkStatusForTests();

  const initial = getWatermarkStatus(1_000_000);
  assert.equal(initial.unlocked, false);
  assert.equal(initial.watermarkEnabled, true);
  assert.equal(initial.remainingMs, 0);

  // Attempting to disable without watching ad must be rejected
  const blocked = setWatermarkEnabled(false, 1_000_500);
  assert.equal(blocked.unlocked, false);
  assert.equal(blocked.watermarkEnabled, true);
});

test('watching a rewarded video ad unlocks and disables the RORN STUDIO watermark until expiry', () => {
  resetWatermarkStatusForTests();
  const t0 = 5_000_000;

  const unlocked = unlockWatermarkRemovalViaAd('ca-app-pub-test/rewarded-watermark', t0);
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.watermarkEnabled, false);
  assert.equal(unlocked.lastAdUnitId, 'ca-app-pub-test/rewarded-watermark');
  assert.equal(unlocked.remainingMs, WATERMARK_UNLOCK_DURATION_MS);

  // While unlocked, user can toggle watermark back on or off freely
  const reEnabled = setWatermarkEnabled(true, t0 + 60_000);
  assert.equal(reEnabled.unlocked, true);
  assert.equal(reEnabled.watermarkEnabled, true);

  const hiddenAgain = setWatermarkEnabled(false, t0 + 120_000);
  assert.equal(hiddenAgain.unlocked, true);
  assert.equal(hiddenAgain.watermarkEnabled, false);

  // Once the 24h window expires, watermark automatically restores and locks again
  const expired = getWatermarkStatus(t0 + WATERMARK_UNLOCK_DURATION_MS + 1);
  assert.equal(expired.unlocked, false);
  assert.equal(expired.watermarkEnabled, true);
  assert.equal(expired.remainingMs, 0);
});

test('formatWatermarkUnlockRemaining produces concise duration labels', () => {
  assert.equal(formatWatermarkUnlockRemaining(0), 'Expired');
  assert.equal(formatWatermarkUnlockRemaining(15 * 60 * 1000), '15m left');
  assert.equal(formatWatermarkUnlockRemaining(3 * 60 * 60 * 1000), '3h left');
  assert.equal(formatWatermarkUnlockRemaining((2 * 60 + 25) * 60 * 1000), '2h 25m left');
});
