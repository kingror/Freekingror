import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_DISPLAY_NAME,
  APP_PACKAGE_NAME,
  SPLASH_DURATION_MS,
  computeSplashProgress,
  formatSplashTimecode,
  getSplashBootPhases,
  getSplashStageLabel,
  getSplashTimelinePreviewTracks,
  getSplashWaveformProfile,
  shouldSkipSplashFromSearch,
} from './splashProgress';

test('APP_DISPLAY_NAME and APP_PACKAGE_NAME match RORN and com.rorn.pro', () => {
  assert.equal(APP_DISPLAY_NAME, 'RORN');
  assert.equal(APP_PACKAGE_NAME, 'com.rorn.pro');
});

test('computeSplashProgress starts at 1%, rises monotonically, and reaches 100%', () => {
  assert.equal(computeSplashProgress(0), 1);
  assert.equal(computeSplashProgress(-100), 1);
  assert.equal(computeSplashProgress(SPLASH_DURATION_MS), 100);
  assert.equal(computeSplashProgress(SPLASH_DURATION_MS + 500), 100);

  let prev = 1;
  for (let ms = 0; ms <= SPLASH_DURATION_MS; ms += 50) {
    const val = computeSplashProgress(ms, SPLASH_DURATION_MS);
    assert.ok(val >= 1 && val <= 100, `progress ${val} out of bounds`);
    assert.ok(val >= prev, `progress decreased from ${prev} to ${val} at ${ms}ms`);
    prev = val;
  }
});

test('getSplashStageLabel returns expected stage labels across 1-100%', () => {
  assert.equal(getSplashStageLabel(1), 'Booting RORN Core');
  assert.equal(getSplashStageLabel(35), 'Loading Timeline & Color Engine');
  assert.equal(getSplashStageLabel(70), 'Calibrating Audio Mixer & Scopes');
  assert.equal(getSplashStageLabel(95), 'Preparing Studio Workspace');
  assert.equal(getSplashStageLabel(100), 'Ready');
});

test('shouldSkipSplashFromSearch only skips when autostart=1', () => {
  assert.equal(shouldSkipSplashFromSearch(''), false);
  assert.equal(shouldSkipSplashFromSearch('?foo=bar'), false);
  assert.equal(shouldSkipSplashFromSearch('?autostart=0'), false);
  assert.equal(shouldSkipSplashFromSearch('?autostart=1'), true);
});

test('getSplashBootPhases tracks done/active/pending phases across 1-100%', () => {
  const early = getSplashBootPhases(10);
  assert.deepEqual(
    early.map((p) => p.status),
    ['active', 'pending', 'pending', 'pending']
  );

  const mid = getSplashBootPhases(45);
  assert.deepEqual(
    mid.map((p) => p.status),
    ['done', 'active', 'pending', 'pending']
  );

  const late = getSplashBootPhases(92);
  assert.deepEqual(
    late.map((p) => p.status),
    ['done', 'done', 'done', 'active']
  );

  const complete = getSplashBootPhases(100);
  assert.deepEqual(
    complete.map((p) => p.status),
    ['done', 'done', 'done', 'done']
  );
});

test('formatSplashTimecode formats elapsedMs as 30fps SMPTE timecode', () => {
  assert.equal(formatSplashTimecode(0), '00:00:00:00');
  assert.equal(formatSplashTimecode(-50), '00:00:00:00');
  assert.equal(formatSplashTimecode(1000, 30), '00:00:01:00');
  assert.equal(formatSplashTimecode(1500, 30), '00:00:01:15');
  assert.equal(formatSplashTimecode(62500, 30), '00:01:02:15');
});

test('getSplashWaveformProfile generates bounded normalized studio bar heights', () => {
  const bars = getSplashWaveformProfile(28);
  assert.equal(bars.length, 28);
  for (const h of bars) {
    assert.ok(h >= 0.22 && h <= 1, `waveform bar height ${h} out of bounds`);
  }
});

test('getSplashTimelinePreviewTracks activates and completes clips across 1-100%', () => {
  const start = getSplashTimelinePreviewTracks(1);
  assert.equal(start.length, 3);
  assert.equal(start[0].clips[0].active, false);

  const mid = getSplashTimelinePreviewTracks(60);
  assert.equal(mid[1].clips[0].completed, true); // V1 Scene A (2..47)
  assert.equal(mid[0].clips[1].active, true); // V2 Scopes (56..88)
  assert.equal(mid[0].clips[1].completed, false);

  const done = getSplashTimelinePreviewTracks(100);
  for (const track of done) {
    for (const clip of track.clips) {
      assert.equal(clip.active, true);
      assert.equal(clip.completed, true);
    }
  }
});
