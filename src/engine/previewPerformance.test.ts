import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ReusableRenderBuffers,
  computeSmoothVideoSync,
  resolvePreviewRenderDimensions,
  shouldEmitThrottledFrame,
  shouldRunThrottledAudioSync,
} from './previewPerformance';

test('resolvePreviewRenderDimensions scales down smoothly during interactive drag/pinch and restores full resolution when settled', () => {
  const full = resolvePreviewRenderDimensions({
    aspectRatio: '16:9',
    isInteracting: false,
    isPlaying: false,
    viewportCssWidth: 1100,
  });
  const playback = resolvePreviewRenderDimensions({
    aspectRatio: '16:9',
    isInteracting: false,
    isPlaying: true,
    viewportCssWidth: 1100,
  });
  const interactive = resolvePreviewRenderDimensions({
    aspectRatio: '16:9',
    isInteracting: true,
    isPlaying: false,
    viewportCssWidth: 1100,
  });

  assert.equal(full.scaleTier, 'full');
  assert.equal(playback.scaleTier, 'playback');
  assert.equal(interactive.scaleTier, 'interactive');
  assert.ok(interactive.width < playback.width);
  assert.ok(playback.width < full.width);
  assert.equal(full.width % 2, 0);
  assert.equal(full.height % 2, 0);
  assert.equal(interactive.width % 2, 0);
  assert.equal(interactive.height % 2, 0);
});

test('resolvePreviewRenderDimensions caps long edge on low-memory devices', () => {
  const lowMem = resolvePreviewRenderDimensions({
    aspectRatio: '16:9',
    isInteracting: false,
    isPlaying: false,
    deviceMemoryGb: 2,
  });
  const highMem = resolvePreviewRenderDimensions({
    aspectRatio: '16:9',
    isInteracting: false,
    isPlaying: false,
    deviceMemoryGb: 8,
  });
  assert.ok(lowMem.width <= 960);
  assert.ok(highMem.width === 1280);
});

test('shouldEmitThrottledFrame limits UI emissions cleanly to target frame interval', () => {
  assert.equal(shouldEmitThrottledFrame(0, 100, 33), true);
  assert.equal(shouldEmitThrottledFrame(100, 116, 33), false);
  assert.equal(shouldEmitThrottledFrame(100, 134, 33), true);
});

test('ReusableRenderBuffers reuses same typed array instance for identical frame size', () => {
  const pool = new ReusableRenderBuffers();
  const bufA = pool.getSharpnessBuffer(960 * 540 * 4);
  const bufB = pool.getSharpnessBuffer(960 * 540 * 4);
  assert.equal(bufA, bufB);

  const h1 = pool.getHistogramScratch(32);
  h1.r[5] = 42;
  const h2 = pool.getHistogramScratch(32);
  assert.equal(h1.r, h2.r);
  assert.equal(h2.r[5], 0);
});

test('computeSmoothVideoSync avoids hard seeks for moderate playback drift and uses rate nudging instead', () => {
  // Moderate 0.35s drift during playback should smoothly nudge rate instead of hard seeking (eliminates ~1s hitch)
  const driftDecision = computeSmoothVideoSync({
    currentTimeSec: 4.0,
    targetTimeSec: 4.35,
    basePlaybackRate: 1,
    isPlaying: true,
    isSeeking: false,
  });
  assert.equal(driftDecision.shouldSeek, false);
  assert.ok(driftDecision.effectivePlaybackRate > 1.0 && driftDecision.effectivePlaybackRate <= 1.08);

  // Large jump > 1.15s should hard-seek
  const jumpDecision = computeSmoothVideoSync({
    currentTimeSec: 1.0,
    targetTimeSec: 4.5,
    basePlaybackRate: 1,
    isPlaying: true,
    isSeeking: false,
  });
  assert.equal(jumpDecision.shouldSeek, true);

  // Paused scrub precision seeks tightly
  const pausedScrub = computeSmoothVideoSync({
    currentTimeSec: 1.0,
    targetTimeSec: 1.12,
    basePlaybackRate: 1,
    isPlaying: false,
    isSeeking: false,
  });
  assert.equal(pausedScrub.shouldSeek, true);

  assert.equal(shouldRunThrottledAudioSync(0, 100, 95), true);
  assert.equal(shouldRunThrottledAudioSync(100, 140, 95), false);
  assert.equal(shouldRunThrottledAudioSync(100, 200, 95), true);
});

