import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_BLUR_REGION,
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  DEFAULT_VFX,
  adjustClipDuration,
  alignClipsToBeatMarkers,
  appendClipAtBack,
  applyClipFadeEdit,
  canDeleteTrack,
  clampBlurRegion,
  clampClipFadeEdit,
  clampTrimEdit,
  clampWaveformVerticalZoom,
  classifyMultiFingerTapGesture,
  classifyWaveformSampleLevel,
  compactTrackGaps,
  composeNestedTransforms,
  computeAudioGainAtTime,
  computeAudioTrackRowHeightPx,
  computeAutoDuckKeyframes,
  computeClipVisualFadeOpacity,
  computeFollowPlayheadScrollLeft,
  computePinchZoomPxPerSec,
  computeSnapResult,
  computeTimelinePanOffset,
  computeTimelineWheelDelta,
  computeWaveformBarHeightPct,
  computeWaveformDetailBarHeightPct,
  computeZoomAnchoredScrollLeft,
  evaluateAudioKeyframes,
  evaluateClipEffectiveTransform,
  evaluateKeyframes,
  extractBeatMarkerTimes,
  findNearestBeatTime,
  findSnapTime,
  formatTimecode,
  formatWaveformGainDbLabel,
  getCanvasDimensions,
  getClipFadeDurations,
  getEffectiveSpeedAtTime,
  getProjectDuration,
  getTrackDeletionSummary,
  insertClipAtFront,
  insertClipAtTime,
  isTrackIsolatedUnlocked,
  isWaveformPeakHot,
  moveClipToTrackAndTime,
  nudgeClipStart,
  resizeBlurRegionFromHandle,
  rippleDeleteClip,
  solveCubicBezier,
  splitClipAtTime,
  toggleLockAllOtherTracks,
} from './timelineMath';
import type { ClipGroup, TimelineClip, TimelineMarker, TimelineTrack } from '../types/editor';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'clip_1',
    assetId: 'asset_1',
    trackId: 'track_v1',
    name: 'Test Clip',
    kind: 'video',
    startTime: 2,
    duration: 6,
    sourceOffset: 0,
    speed: 1,
    speedRamp: 'none',
    reversed: false,
    freezeFrame: false,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    audioKeyframes: [],
    colorGrade: { ...DEFAULT_COLOR_GRADE },
    vfx: { ...DEFAULT_VFX },
    chromaKey: { ...DEFAULT_CHROMA_KEY },
    transitionIn: { type: 'none', duration: 0.5 },
    audio: { ...DEFAULT_AUDIO_CONFIG },
    ...overrides,
  };
}

test('formatTimecode renders SMPTE HH:MM:SS:FF accurately', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(1.5, 30), '00:00:01:15');
  assert.equal(formatTimecode(65.25, 24), '00:01:05:06');
  assert.equal(formatTimecode(-4, 30), '00:00:00:00');
});

test('getProjectDuration computes maximum end timestamp', () => {
  const c1 = makeClip({ startTime: 0, duration: 4 });
  const c2 = makeClip({ id: 'c2', startTime: 3.5, duration: 5 });
  assert.equal(getProjectDuration([c1, c2]), 8.5);
  assert.equal(getProjectDuration([]), 0);
});

test('evaluateKeyframes interpolates linear and eased curves', () => {
  const clip = makeClip({
    keyframes: [
      { id: 'k1', time: 0, easing: 'linear', x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      { id: 'k2', time: 4, easing: 'linear', x: 0.4, y: -0.2, scale: 1.5, rotation: 90, opacity: 0.5 },
    ],
  });
  const mid = evaluateKeyframes(clip, 2);
  assert.ok(Math.abs(mid.x - 0.2) < 1e-6);
  assert.ok(Math.abs(mid.scale - 1.25) < 1e-6);
  assert.ok(Math.abs(mid.rotation - 45) < 1e-6);
  assert.ok(Math.abs(mid.opacity - 0.75) < 1e-6);
});

test('evaluateAudioKeyframes interpolates stereo pan and volume smoothly', () => {
  const clip = makeClip({
    kind: 'audio',
    duration: 4,
    audioKeyframes: [
      { id: 'a1', time: 0, easing: 'linear', volume: 50, pan: -100 },
      { id: 'a2', time: 4, easing: 'linear', volume: 150, pan: 100 },
    ],
  });
  const mid = evaluateAudioKeyframes(clip, 2);
  assert.ok(Math.abs(mid.volume - 100) < 1e-6);
  assert.ok(Math.abs(mid.pan - 0) < 1e-6);
});

test('splitClipAtTime splits clip, video keyframes, audio keyframes, and sourceOffset cleanly', () => {
  const clip = makeClip({
    startTime: 2,
    duration: 6,
    sourceOffset: 1,
    speed: 1.5,
    keyframes: [
      { id: 'k1', time: 1, easing: 'linear', x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      { id: 'k2', time: 5, easing: 'linear', x: 0.5, y: 0, scale: 1.2, rotation: 0, opacity: 1 },
    ],
    audioKeyframes: [
      { id: 'ak1', time: 4.5, easing: 'linear', volume: 80, pan: -25 },
    ],
  });
  const res = splitClipAtTime(clip, 5);
  assert.ok(res !== null);
  const [left, right] = res;
  assert.equal(left.duration, 3);
  assert.equal(left.keyframes.length, 1);
  assert.equal(right.startTime, 5);
  assert.equal(right.duration, 3);
  assert.equal(right.sourceOffset, 5.5);
  assert.equal(right.keyframes.length, 1);
  assert.equal(right.keyframes[0].time, 2);
  assert.equal(right.audioKeyframes.length, 1);
  assert.equal(right.audioKeyframes[0].time, 1.5);
  assert.equal(splitClipAtTime(clip, 2.05), null);
});

test('moveClipToTrackAndTime, adjustClipDuration, and nudgeClipStart enforce track rules', () => {
  const v2: TimelineTrack = { id: 'track_v2', type: 'overlay', role: 'overlay', label: 'V2', muted: false, locked: false, hidden: false };
  const a1: TimelineTrack = { id: 'track_a1', type: 'audio', role: 'music', label: 'A1', muted: false, locked: false, hidden: false };
  const clip = makeClip({ trackId: 'track_v1', startTime: 2, duration: 5 });

  const movedOverlay = moveClipToTrackAndTime(clip, v2, 3.5);
  assert.equal(movedOverlay.trackId, 'track_v2');
  assert.equal(movedOverlay.startTime, 3.5);

  // Should refuse moving video clip onto audio track
  const refused = moveClipToTrackAndTime(clip, a1, 4);
  assert.equal(refused.trackId, 'track_v1');

  const resized = adjustClipDuration(clip, 12.345);
  assert.equal(resized.duration, 12.345);

  const nudged = nudgeClipStart(clip, 15, 30);
  assert.equal(nudged.startTime, 2.5);
});

test('findSnapTime snaps near playhead and clip boundaries', () => {
  const c1 = makeClip({ id: 'c1', startTime: 0, duration: 4 });
  const c2 = makeClip({ id: 'c2', startTime: 6, duration: 3 });
  assert.equal(findSnapTime(3.92, [c1, c2], 'c2', 10, 0.15), 4);
  assert.equal(findSnapTime(9.95, [c1, c2], 'c2', 10, 0.15), 10);
  assert.equal(findSnapTime(5.0, [c1, c2], 'c2', 10, 0.15), 5.0);
});

test('getEffectiveSpeedAtTime computes speed ramps and getCanvasDimensions keeps even pixels', () => {
  assert.ok(getEffectiveSpeedAtTime(1, 'hero', 0.5) < 0.6);
  assert.ok(getEffectiveSpeedAtTime(1, 'hero', 0.1) > 1.8);
  const portrait = getCanvasDimensions('9:16', 1280);
  assert.equal(portrait.width % 2, 0);
  assert.equal(portrait.height, 1280);
});

test('computeAudioGainAtTime applies fadeIn and fadeOut envelopes with audio keyframes', () => {
  const clip = makeClip({
    duration: 4,
    audio: { ...DEFAULT_AUDIO_CONFIG, volume: 100, fadeIn: 1, fadeOut: 1 },
  });
  assert.ok(Math.abs(computeAudioGainAtTime(clip, 0.5) - 0.5) < 1e-6);
  assert.ok(Math.abs(computeAudioGainAtTime(clip, 2.0) - 1.0) < 1e-6);
  assert.ok(Math.abs(computeAudioGainAtTime(clip, 3.75) - 0.25) < 1e-6);
});

test('insertClipAtFront, appendClipAtBack, insertClipAtTime, and rippleDeleteClip manage track order cleanly', () => {
  const existing1 = makeClip({ id: 'v1_a', trackId: 'track_v1', startTime: 0, duration: 4 });
  const existing2 = makeClip({ id: 'v1_b', trackId: 'track_v1', startTime: 4, duration: 5 });
  const otherTrack = makeClip({ id: 'a1_a', trackId: 'track_a1', startTime: 0, duration: 9 });

  const frontNew = makeClip({ id: 'v_front', duration: 3 });
  const afterFront = insertClipAtFront([existing1, existing2, otherTrack], frontNew, 'track_v1');
  assert.equal(afterFront.find((c) => c.id === 'v_front')?.startTime, 0);
  assert.equal(afterFront.find((c) => c.id === 'v1_a')?.startTime, 3);
  assert.equal(afterFront.find((c) => c.id === 'v1_b')?.startTime, 7);
  // Unrelated audio track untouched
  assert.equal(afterFront.find((c) => c.id === 'a1_a')?.startTime, 0);

  const backNew = makeClip({ id: 'v_back', duration: 2.5 });
  const afterBack = appendClipAtBack(afterFront, backNew, 'track_v1');
  assert.equal(afterBack.find((c) => c.id === 'v_back')?.startTime, 12);

  const midNew = makeClip({ id: 'v_mid', duration: 2 });
  const afterMid = insertClipAtTime([existing1, existing2], midNew, 'track_v1', 4, true);
  assert.equal(afterMid.find((c) => c.id === 'v_mid')?.startTime, 4);
  assert.equal(afterMid.find((c) => c.id === 'v1_b')?.startTime, 6);

  const afterRippleDel = rippleDeleteClip(afterMid, 'v_mid');
  assert.equal(afterRippleDel.length, 2);
  assert.equal(afterRippleDel.find((c) => c.id === 'v1_b')?.startTime, 4);
});

test('computeSnapResult and clampTrimEdit clamp source offsets and media ceilings', () => {
  const c1 = makeClip({ id: 'c1', startTime: 0, duration: 5 });
  const snap = computeSnapResult(4.92, [c1], 'c2', 12, 0.15);
  assert.equal(snap.time, 5);
  assert.equal(snap.snappedTo, 5);

  const leftTrim = clampTrimEdit(2, 6, 1, 'trimLeft', 1.5, 0.3, 10);
  assert.equal(leftTrim.startTime, 3.5);
  assert.equal(leftTrim.duration, 4.5);
  assert.equal(leftTrim.sourceOffset, 2.5);

  // Right trim capped by asset duration (10s - 1s offset = 9s max duration)
  const rightTrim = clampTrimEdit(2, 6, 1, 'trimRight', 8, 0.3, 10);
  assert.equal(rightTrim.duration, 9);
});

test('compactTrackGaps closes lane gaps sequentially and computeSnapResult honors marker targets', () => {
  const c1 = makeClip({ id: 'c1', trackId: 'track_v1', startTime: 2, duration: 3 });
  const c2 = makeClip({ id: 'c2', trackId: 'track_v1', startTime: 8.5, duration: 4 });
  const other = makeClip({ id: 'a1', trackId: 'track_a1', startTime: 3, duration: 5 });

  const compacted = compactTrackGaps([c1, c2, other], 'track_v1');
  assert.equal(compacted.find((c) => c.id === 'c1')?.startTime, 0);
  assert.equal(compacted.find((c) => c.id === 'c2')?.startTime, 3);
  assert.equal(compacted.find((c) => c.id === 'a1')?.startTime, 3);

  const markerSnap = computeSnapResult(4.42, [c1], 'c2', 10, 0.15, [4.5]);
  assert.equal(markerSnap.time, 4.5);
  assert.equal(markerSnap.snappedTo, 4.5);
});

test('computeAutoDuckKeyframes generates smooth ducking dips under overlapping voice/SFX', () => {
  const music = makeClip({
    id: 'music_1',
    kind: 'audio',
    trackId: 'track_a1',
    startTime: 0,
    duration: 10,
    audio: { ...DEFAULT_AUDIO_CONFIG, volume: 100 },
  });
  const voice = makeClip({
    id: 'vo_1',
    kind: 'audio',
    trackId: 'track_a3',
    startTime: 3,
    duration: 2,
  });

  const kfs = computeAutoDuckKeyframes(music, [voice], 30);
  assert.ok(kfs.length >= 4);
  const midDuck = evaluateAudioKeyframes({ ...music, audioKeyframes: kfs }, 4.0);
  const beforeDuck = evaluateAudioKeyframes({ ...music, audioKeyframes: kfs }, 0.5);
  assert.ok(midDuck.volume <= 35);
  assert.ok(beforeDuck.volume >= 95);
});

import {
  applyTransitionBetweenClips,
  detectBeatMarkerTimes,
  findTimelineClipSeams,
  getPipPresetPatch,
} from './timelineMath';

test('getPipPresetPatch positions PiP/split clips and splitClipAtTime preserves mask shape, feather, and motionPreset', () => {
  const pip = getPipPresetPatch('topRight');
  assert.equal(pip.mask, 'rounded');
  assert.ok((pip.transform.x ?? 0) > 0);
  assert.ok((pip.transform.y ?? 0) < 0);
  assert.ok((pip.transform.scale ?? 1) < 0.5);

  const splitL = getPipPresetPatch('splitLeft');
  assert.equal(splitL.mask, 'splitLeft');

  const maskedClip = makeClip({
    mask: 'circle',
    feather: 45,
    motionPreset: { preset: 'kenBurnsIn', intensity: 65, speed: 1.2 },
  });
  const parts = splitClipAtTime(maskedClip, 5);
  assert.ok(parts !== null);
  assert.equal(parts[0].mask, 'circle');
  assert.equal(parts[1].mask, 'circle');
  assert.equal(parts[0].feather, 45);
  assert.equal(parts[1].feather, 45);
  assert.equal(parts[0].motionPreset?.preset, 'kenBurnsIn');
  assert.equal(parts[1].motionPreset?.preset, 'kenBurnsIn');
});

test('findTimelineClipSeams detects cut seams between adjacent visual clips and ignores audio/large gaps', () => {
  const v1: TimelineTrack = { id: 'track_v1', type: 'video', role: 'main', label: 'V1', muted: false, locked: false, hidden: false };
  const a1: TimelineTrack = { id: 'track_a1', type: 'audio', role: 'music', label: 'A1', muted: false, locked: false, hidden: false };

  const c1 = makeClip({ id: 'c1', trackId: 'track_v1', startTime: 0, duration: 5 });
  const c2 = makeClip({ id: 'c2', trackId: 'track_v1', startTime: 5, duration: 4 });
  const c3 = makeClip({ id: 'c3', trackId: 'track_v1', startTime: 12, duration: 3 }); // 3s gap -> not a cut seam
  const ac1 = makeClip({ id: 'ac1', kind: 'audio', trackId: 'track_a1', startTime: 0, duration: 4 });
  const ac2 = makeClip({ id: 'ac2', kind: 'audio', trackId: 'track_a1', startTime: 4, duration: 4 });

  const seams = findTimelineClipSeams([c1, c2, c3, ac1, ac2], [v1, a1]);
  assert.equal(seams.length, 1);
  assert.equal(seams[0].leftClipId, 'c1');
  assert.equal(seams[0].rightClipId, 'c2');
  assert.equal(seams[0].time, 5);
});

test('applyTransitionBetweenClips assigns transitionIn and snaps tiny gaps cleanly', () => {
  const c1 = makeClip({ id: 'c1', trackId: 'track_v1', startTime: 0, duration: 5 });
  const c2 = makeClip({ id: 'c2', trackId: 'track_v1', startTime: 5.2, duration: 4 });

  const updated = applyTransitionBetweenClips([c1, c2], 'c2', 'pushLeft', 0.75, 'c1');
  const nextC2 = updated.find((c) => c.id === 'c2')!;
  assert.equal(nextC2.startTime, 5);
  assert.equal(nextC2.transitionIn.type, 'pushLeft');
  assert.equal(nextC2.transitionIn.duration, 0.75);
});

import {
  computeGridAwareSnapResult,
  getTimelineGridStep,
  quantizeToFrameBoundary,
} from './timelineMath';

test('detectBeatMarkerTimes extracts spaced waveform transients within clip bounds', () => {
  const waveform = [0.2, 0.9, 0.3, 0.2, 0.85, 0.25, 0.2, 0.95, 0.3, 0.2, 0.88, 0.2];
  const beats = detectBeatMarkerTimes(waveform, 1.0, 10.0, 1.0, 8);
  assert.ok(beats.length >= 2);
  for (let i = 1; i < beats.length; i++) {
    assert.ok(beats[i] - beats[i - 1] >= 1.0 - 1e-6);
  }
  assert.ok(beats.every((b) => b >= 1.0 && b < 11.0));
});

test('getTimelineGridStep, quantizeToFrameBoundary, and computeGridAwareSnapResult snap to markers, grid lines, and 30fps frames', () => {
  assert.equal(getTimelineGridStep(40), 1);
  assert.equal(getTimelineGridStep(64), 0.5);
  assert.equal(getTimelineGridStep(120), 0.25);

  assert.equal(quantizeToFrameBoundary(1.033, 30), 1.033);
  assert.equal(quantizeToFrameBoundary(1.501, 30), 1.5);

  const c1 = makeClip({ id: 'c1', startTime: 0, duration: 4 });
  // Priority 1: marker / clip edge when magnetic snap is enabled
  const markerHit = computeGridAwareSnapResult({
    candidateTime: 3.93,
    clips: [c1],
    excludeClipIds: ['c2'],
    playhead: 10,
    thresholdSeconds: 0.12,
    markerTimes: [5.5],
    snapEnabled: true,
    gridSnapEnabled: true,
    gridStepSec: 0.5,
  });
  assert.equal(markerHit.time, 4);
  assert.equal(markerHit.snapKind, 'magnetic');

  // Priority 2: visual grid line when magnetic targets are out of range
  const gridHit = computeGridAwareSnapResult({
    candidateTime: 2.43,
    clips: [c1],
    excludeClipIds: ['c2'],
    playhead: 10,
    thresholdSeconds: 0.12,
    markerTimes: [5.5],
    snapEnabled: true,
    gridSnapEnabled: true,
    gridStepSec: 0.5,
  });
  assert.equal(gridHit.time, 2.5);
  assert.equal(gridHit.snapKind, 'grid');
  assert.equal(gridHit.snappedTo, 2.5);

  // Priority 3: frame boundary quantization between grid lines
  const frameHit = computeGridAwareSnapResult({
    candidateTime: 2.21,
    clips: [c1],
    excludeClipIds: ['c2'],
    playhead: 10,
    thresholdSeconds: 0.1,
    markerTimes: [],
    snapEnabled: false,
    gridSnapEnabled: true,
    gridStepSec: 0.5,
    fps: 30,
  });
  assert.equal(frameHit.snapKind, 'frame');
  assert.equal(frameHit.time, 2.2);
});

test('solveCubicBezier and evaluateKeyframes evaluate custom Bezier easing curves accurately', () => {
  // Linear Bezier [0, 0, 1, 1]
  assert.ok(Math.abs(solveCubicBezier(0.25, 0, 0, 1, 1) - 0.25) < 1e-4);
  assert.ok(Math.abs(solveCubicBezier(0.75, 0, 0, 1, 1) - 0.75) < 1e-4);

  // Steep ease-out Bezier [0, 1, 0.2, 1] accelerates early
  const fastEarly = solveCubicBezier(0.2, 0, 1, 0.2, 1);
  assert.ok(fastEarly > 0.55);

  // Overshoot spring Bezier [0.22, 1.35, 0.36, 1] exceeds 1 mid-curve
  const overshoot = solveCubicBezier(0.6, 0.22, 1.35, 0.36, 1);
  assert.ok(overshoot > 1.0);

  const clip = makeClip({
    keyframes: [
      { id: 'k1', time: 0, easing: 'linear', x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      {
        id: 'k2',
        time: 4,
        easing: 'bezier',
        bezier: [0, 1, 0.2, 1],
        x: 0.5,
        y: 0,
        scale: 2,
        rotation: 0,
        opacity: 1,
      },
    ],
  });
  const tf = evaluateKeyframes(clip, 1); // t = 0.25 -> steep ease-out > 0.5
  assert.ok(tf.scale > 1.55);
  assert.ok(tf.x > 0.27);
});

test('toggleLockAllOtherTracks isolates a track and toggles unlock cleanly', () => {
  const sampleTracks: TimelineTrack[] = [
    { id: 't1', type: 'text', role: 'titles', label: 'T1', muted: false, locked: false, hidden: false },
    { id: 'v1', type: 'video', role: 'main', label: 'V1', muted: false, locked: true, hidden: false },
    { id: 'a1', type: 'audio', role: 'music', label: 'A1', muted: false, locked: false, hidden: false },
  ];

  // Lock all others except v1 (also unlocks v1)
  const isolatedV1 = toggleLockAllOtherTracks(sampleTracks, 'v1');
  assert.equal(isolatedV1.find((t) => t.id === 'v1')?.locked, false);
  assert.equal(isolatedV1.find((t) => t.id === 't1')?.locked, true);
  assert.equal(isolatedV1.find((t) => t.id === 'a1')?.locked, true);
  assert.equal(isTrackIsolatedUnlocked(isolatedV1, 'v1'), true);

  // Calling again on the already-isolated track unlocks all tracks
  const unlockedAll = toggleLockAllOtherTracks(isolatedV1, 'v1');
  assert.ok(unlockedAll.every((t) => !t.locked));
  assert.equal(isTrackIsolatedUnlocked(unlockedAll, 'v1'), false);
});

test('getClipFadeDurations, clampClipFadeEdit, applyClipFadeEdit, and computeClipVisualFadeOpacity manage fade handles cleanly', () => {
  const videoClip = makeClip({ kind: 'video', duration: 5.0 });
  assert.deepEqual(getClipFadeDurations(videoClip), { fadeIn: 0, fadeOut: 0 });
  assert.equal(computeClipVisualFadeOpacity(videoClip, 0), 1);

  const withFadeIn = applyClipFadeEdit(videoClip, 'fadeIn', 1.5);
  assert.equal(withFadeIn.fadeIn, 1.5);
  assert.equal(withFadeIn.audio.fadeIn, 1.5);
  assert.equal(computeClipVisualFadeOpacity(withFadeIn, 0), 0);
  assert.ok(Math.abs(computeClipVisualFadeOpacity(withFadeIn, 0.75) - 0.5) < 1e-6);
  assert.equal(computeClipVisualFadeOpacity(withFadeIn, 2.5), 1);

  // Fade out cannot cross fade in (5.0 - 1.5 = 3.5s max)
  assert.equal(clampClipFadeEdit(withFadeIn, 'fadeOut', 4.5), 3.5);
  assert.equal(clampClipFadeEdit(withFadeIn, 'fadeOut', -1), 0);

  const withBothFades = applyClipFadeEdit(withFadeIn, 'fadeOut', 1.0);
  assert.ok(Math.abs(computeClipVisualFadeOpacity(withBothFades, 4.5) - 0.5) < 1e-6);
  assert.equal(computeClipVisualFadeOpacity(withBothFades, 5.0), 0);

  // Audio clip updates audio.fadeIn/fadeOut cleanly
  const audioClip = makeClip({
    kind: 'audio',
    trackId: 'track_a1',
    duration: 4.0,
    audio: { ...DEFAULT_AUDIO_CONFIG, fadeIn: 0.4, fadeOut: 0.6 },
  });
  assert.deepEqual(getClipFadeDurations(audioClip), { fadeIn: 0.4, fadeOut: 0.6 });
  const audioEdited = applyClipFadeEdit(audioClip, 'fadeIn', 1.25);
  assert.equal(audioEdited.audio.fadeIn, 1.25);

  // Splitting preserves fadeIn on left half and fadeOut on right half
  const splitRes = splitClipAtTime(withBothFades, withBothFades.startTime + 2.5);
  assert.ok(splitRes);
  const [leftHalf, rightHalf] = splitRes;
  assert.equal(leftHalf.fadeIn, 1.5);
  assert.equal(leftHalf.fadeOut, 0);
  assert.equal(rightHalf.fadeIn, 0);
  assert.equal(rightHalf.fadeOut, 1.0);
});

test('extractBeatMarkerTimes, findNearestBeatTime, computeGridAwareSnapResult, and alignClipsToBeatMarkers enforce Auto-Snap to Beat', () => {
  const markers: TimelineMarker[] = [
    { id: 'mk_intro', time: 0, label: 'Intro', color: '#22d3ee' },
    { id: 'mk_beat_1', time: 1.6, label: 'Beat 2', color: '#f97316' },
    { id: 'mk_beat_0', time: 0.8, label: 'Beat 1', color: '#f97316' },
    { id: 'mk_drop', time: 5.5, label: 'Scene Cut', color: '#22d3ee' },
    { id: 'mk_beat_2', time: 2.4, label: 'Beat 3', color: '#f97316' },
  ];
  const beatTimes = extractBeatMarkerTimes(markers);
  assert.deepEqual(beatTimes, [0.8, 1.6, 2.4]);

  // Forces alignment to nearest beat regardless of distance
  assert.deepEqual(findNearestBeatTime(1.1, beatTimes), { time: 0.8, snappedTo: 0.8 });
  assert.deepEqual(findNearestBeatTime(2.9, beatTimes), { time: 2.4, snappedTo: 2.4 });
  assert.deepEqual(findNearestBeatTime(1.1, []), { time: 1.1, snappedTo: null });

  const forcedSnap = computeGridAwareSnapResult({
    candidateTime: 1.95,
    clips: [],
    playhead: 10,
    thresholdSeconds: 0.05,
    markerTimes: [0, 5.5],
    snapEnabled: true,
    gridSnapEnabled: true,
    beatSnapEnabled: true,
    beatMarkerTimes: beatTimes,
    gridStepSec: 0.5,
    fps: 30,
  });
  assert.equal(forcedSnap.snapKind, 'beat');
  assert.equal(forcedSnap.time, 1.6);

  const tracks: TimelineTrack[] = [
    { id: 'track_v1', type: 'video', role: 'main', label: 'V1', muted: false, locked: false, hidden: false },
    { id: 'track_v2', type: 'overlay', role: 'overlay', label: 'V2', muted: false, locked: true, hidden: false },
    { id: 'track_a1', type: 'audio', role: 'music', label: 'A1', muted: false, locked: false, hidden: false },
  ];
  const clips: TimelineClip[] = [
    makeClip({ id: 'c_origin', trackId: 'track_v1', startTime: 0 }),
    makeClip({ id: 'c_title', trackId: 'track_v1', startTime: 1.28 }),
    makeClip({ id: 'c_locked', trackId: 'track_v2', startTime: 1.3 }),
    makeClip({ id: 'c_audio_src', kind: 'audio', trackId: 'track_a1', startTime: 0 }),
  ];

  const aligned = alignClipsToBeatMarkers({
    clips,
    tracks,
    beatTimes,
    excludeClipIds: ['c_audio_src'],
    preserveOriginClips: true,
  });
  assert.equal(aligned.find((c) => c.id === 'c_origin')?.startTime, 0);
  assert.equal(aligned.find((c) => c.id === 'c_title')?.startTime, 1.6);
  assert.equal(aligned.find((c) => c.id === 'c_locked')?.startTime, 1.3);
  assert.equal(aligned.find((c) => c.id === 'c_audio_src')?.startTime, 0);
});

test('waveform vertical zoom scales peak/silence visibility and canDeleteTrack protects last track', () => {
  assert.equal(clampWaveformVerticalZoom(0.1), 0.5);
  assert.equal(clampWaveformVerticalZoom(1.0), 1.0);
  assert.equal(clampWaveformVerticalZoom(2.5), 2.5);
  assert.equal(clampWaveformVerticalZoom(9.0), 4.0);

  // Silence floor stays at minimum 4% regardless of zoom; quiet/mid peaks scale upward cleanly
  assert.equal(computeWaveformBarHeightPct(0, 4.0), 4);
  assert.equal(computeWaveformBarHeightPct(0.2, 1.0), 15);
  assert.equal(computeWaveformBarHeightPct(0.2, 2.0), 30);
  assert.equal(computeWaveformBarHeightPct(0.2, 4.0), 60);
  assert.equal(computeWaveformBarHeightPct(0.95, 3.0), 96);

  assert.equal(isWaveformPeakHot(0.3, 1.0), false);
  assert.equal(isWaveformPeakHot(0.3, 3.0), true);

  // Audio track lanes expand vertically on waveform zoom while visual tracks stay compact
  assert.equal(computeAudioTrackRowHeightPx('audio', 1.0, 38), 38);
  assert.equal(computeAudioTrackRowHeightPx('audio', 4.0, 38), 68);
  assert.equal(computeAudioTrackRowHeightPx('video', 4.0, 38), 38);

  // Nonlinear quiet detail boost reveals faint audio while keeping pure silence floor flat
  assert.equal(computeWaveformDetailBarHeightPct(0.015, 4.0, true), 4);
  const quietLinear = computeWaveformBarHeightPct(0.06, 3.0);
  const quietBoosted = computeWaveformDetailBarHeightPct(0.06, 3.0, true);
  assert.ok(quietBoosted > quietLinear);
  assert.equal(computeWaveformDetailBarHeightPct(0.06, 3.0, false), quietLinear);

  assert.equal(classifyWaveformSampleLevel(0.02, 4.0), 'silence');
  assert.equal(classifyWaveformSampleLevel(0.08, 2.0), 'quiet');
  assert.equal(classifyWaveformSampleLevel(0.4, 1.5), 'normal');
  assert.equal(classifyWaveformSampleLevel(0.95, 1.0), 'hot');

  assert.equal(formatWaveformGainDbLabel(0.5), '-6 dB');
  assert.equal(formatWaveformGainDbLabel(1.0), '0 dB');
  assert.equal(formatWaveformGainDbLabel(2.0), '+6 dB');
  assert.equal(formatWaveformGainDbLabel(4.0), '+12 dB');

  const twoTracks: TimelineTrack[] = [
    { id: 't1', type: 'video', role: 'main', label: 'V1', muted: false, locked: false, hidden: false },
    { id: 't2', type: 'audio', role: 'music', label: 'A1', muted: false, locked: false, hidden: false },
  ];
  assert.equal(canDeleteTrack(twoTracks), true);
  assert.equal(canDeleteTrack([twoTracks[0]]), false);
  assert.equal(canDeleteTrack([]), false);

  const summaryWithClips = getTrackDeletionSummary(twoTracks[0], [
    makeClip({ id: 'c1', trackId: 't1', name: 'Intro Shot', duration: 2.5 }),
    makeClip({ id: 'c2', trackId: 't1', name: 'Main Scene', duration: 4.0 }),
    makeClip({ id: 'c3', trackId: 't2', name: 'Score', duration: 6.0 }),
  ]);
  assert.equal(summaryWithClips.trackId, 't1');
  assert.equal(summaryWithClips.clipCount, 2);
  assert.deepEqual(summaryWithClips.clipNames, ['Intro Shot', 'Main Scene']);
  assert.equal(summaryWithClips.totalClipDurationSec, 6.5);

  const emptySummary = getTrackDeletionSummary(twoTracks[1], []);
  assert.equal(emptySummary.clipCount, 0);
  assert.equal(emptySummary.totalClipDurationSec, 0);
});

test('computeTimelineWheelDelta and computeTimelinePanOffset convert wheel and drag pan over clips', () => {
  // Without vertical track overflow, vertical wheel scrolls horizontally along clips
  assert.deepEqual(
    computeTimelineWheelDelta({ deltaX: 0, deltaY: 120, shiftKey: false, hasVerticalOverflow: false }),
    { scrollLeftDelta: 120, scrollTopDelta: 0 }
  );
  // With vertical overflow, Shift+Wheel scrolls horizontally and regular wheel scrolls tracks
  assert.deepEqual(
    computeTimelineWheelDelta({ deltaX: 0, deltaY: 120, shiftKey: true, hasVerticalOverflow: true }),
    { scrollLeftDelta: 120, scrollTopDelta: 0 }
  );
  assert.deepEqual(
    computeTimelineWheelDelta({ deltaX: 0, deltaY: 120, shiftKey: false, hasVerticalOverflow: true }),
    { scrollLeftDelta: 0, scrollTopDelta: 120 }
  );
  // Trackpad horizontal swipe scrolls horizontally
  assert.deepEqual(
    computeTimelineWheelDelta({ deltaX: 85, deltaY: 10, shiftKey: false, hasVerticalOverflow: true }),
    { scrollLeftDelta: 85, scrollTopDelta: 0 }
  );

  // Dragging left (-80px) pans timeline forward (+80px) and floors at 0
  assert.deepEqual(
    computeTimelinePanOffset({
      origScrollLeft: 100,
      origScrollTop: 20,
      startX: 200,
      startY: 50,
      currX: 120,
      currY: 40,
    }),
    { scrollLeft: 180, scrollTop: 30 }
  );
  assert.deepEqual(
    computeTimelinePanOffset({
      origScrollLeft: 30,
      origScrollTop: 5,
      startX: 100,
      startY: 10,
      currX: 250,
      currY: 50,
    }),
    { scrollLeft: 0, scrollTop: 0 }
  );
});

test('computeZoomAnchoredScrollLeft and computeFollowPlayheadScrollLeft synchronize clip lanes with playhead and zoom level', () => {
  // Playhead at 10s (640px at 64px/s) sits at viewportX = 240px when scrollLeft = 400
  // Zooming to 128px/s moves playhead to 1280px; anchored scrollLeft keeps playhead at 240px -> 1040px
  const zoomedInScroll = computeZoomAnchoredScrollLeft({
    prevZoom: 64,
    nextZoom: 128,
    playhead: 10,
    currentScrollLeft: 400,
    viewportWidth: 800,
    nextContentWidth: 4000,
  });
  assert.equal(zoomedInScroll, 1040);
  assert.equal(10 * 128 - zoomedInScroll, 240);

  // When playhead is off-screen, anchor viewport center timestamp instead
  const offscreenZoomScroll = computeZoomAnchoredScrollLeft({
    prevZoom: 64,
    nextZoom: 128,
    playhead: 2,
    currentScrollLeft: 1000,
    viewportWidth: 800,
    nextContentWidth: 5000,
  });
  // Center time = (1000 + 400) / 64 = 21.875s -> at 128px/s center is 2800px -> scrollLeft = 2400px
  assert.equal(offscreenZoomScroll, 2400);

  // Follow playhead when it stays comfortably inside visible viewport
  assert.equal(
    computeFollowPlayheadScrollLeft({
      playhead: 5,
      zoomPxPerSec: 100,
      currentScrollLeft: 200,
      viewportWidth: 800,
      contentWidth: 3000,
    }),
    200
  );

  // Advance scroll when playhead crosses past the right viewport margin (200 + 800 - 48 = 952)
  const forwardFollow = computeFollowPlayheadScrollLeft({
    playhead: 12,
    zoomPxPerSec: 100,
    currentScrollLeft: 200,
    viewportWidth: 800,
    contentWidth: 3000,
  });
  assert.ok(forwardFollow > 200);
  assert.ok(1200 >= forwardFollow && 1200 <= forwardFollow + 800);

  // Rewind scroll when playhead jumps behind left edge
  const backFollow = computeFollowPlayheadScrollLeft({
    playhead: 1,
    zoomPxPerSec: 100,
    currentScrollLeft: 900,
    viewportWidth: 800,
    contentWidth: 3000,
  });
  assert.equal(backFollow, 0);
});

test('evaluateClipEffectiveTransform composes track and group composition keyframes simultaneously', () => {
  const tracks: TimelineTrack[] = [
    {
      id: 'track_v2',
      type: 'overlay',
      role: 'overlay',
      label: 'V2',
      muted: false,
      locked: false,
      hidden: false,
      transform: { ...DEFAULT_TRANSFORM },
      keyframes: [
        { id: 'tk1', time: 0, easing: 'linear', x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        { id: 'tk2', time: 4, easing: 'linear', x: 0.2, y: 0, scale: 1.5, rotation: 0, opacity: 0.8 },
      ],
    },
  ];
  const groups: ClipGroup[] = [
    {
      id: 'grp_hero',
      name: 'Hero Stack',
      clipIds: ['clip_a'],
      transform: { ...DEFAULT_TRANSFORM },
      keyframes: [
        { id: 'gk1', time: 0, easing: 'linear', x: 0, y: -0.1, scale: 1, rotation: 0, opacity: 1 },
        { id: 'gk2', time: 4, easing: 'linear', x: 0, y: 0.1, scale: 0.8, rotation: 10, opacity: 1 },
      ],
    },
  ];
  const clipA = makeClip({
    id: 'clip_a',
    trackId: 'track_v2',
    startTime: 0,
    duration: 6,
    transform: { ...DEFAULT_TRANSFORM, x: 0.1, y: 0, scale: 0.5, opacity: 1 },
  });

  // At playhead = 2s: track tf => x=0.1, scale=1.25, opacity=0.9; group tf => y=0, scale=0.9, rot=5
  const tf = evaluateClipEffectiveTransform(clipA, 2, 2, tracks, groups);
  assert.ok(tf.scale > 0.55 && tf.scale < 0.58); // 0.5 * 1.25 * 0.9 = 0.5625
  assert.ok(Math.abs(tf.opacity - 0.9) < 0.01);
  assert.equal(tf.rotation, 5);

  const composed = composeNestedTransforms(
    { ...DEFAULT_TRANSFORM, x: 0.1, y: 0, scale: 0.5, rotation: 0, opacity: 0.5 },
    { ...DEFAULT_TRANSFORM, x: 0.2, y: -0.1, scale: 2, rotation: 0, opacity: 0.5 }
  );
  assert.equal(composed.x, 0.4);
  assert.equal(composed.y, -0.1);
  assert.equal(composed.scale, 1);
  assert.equal(composed.opacity, 0.25);
});

test('blur region resize and clamping keep blurred screen area strictly inside normalized frame', () => {
  const region = clampBlurRegion({ ...DEFAULT_BLUR_REGION, enabled: true });
  assert.equal(region.x, 0.5);
  assert.equal(region.width, 0.34);

  const movedOut = resizeBlurRegionFromHandle(region, 'move', 2, -2);
  assert.ok(movedOut.x <= 1 - movedOut.width * 0.5 + 1e-6);
  assert.ok(movedOut.y >= movedOut.height * 0.5 - 1e-6);

  const grownSE = resizeBlurRegionFromHandle(region, 'se', 0.1, 0.1);
  assert.ok(grownSE.width > region.width);
  assert.ok(grownSE.height > region.height);

  const tinyNW = resizeBlurRegionFromHandle(region, 'nw', 5, 5);
  assert.ok(tinyNW.width >= 0.06);
  assert.ok(tinyNW.height >= 0.06);
});

test('computePinchZoomPxPerSec and classifyMultiFingerTapGesture handle mobile touch gestures', () => {
  assert.equal(computePinchZoomPxPerSec(64, 100, 150), 96);
  assert.equal(computePinchZoomPxPerSec(64, 100, 10), 24);
  assert.equal(computePinchZoomPxPerSec(120, 100, 300), 180);

  assert.equal(
    classifyMultiFingerTapGesture({ maxTouches: 2, durationMs: 140, maxMovementPx: 6 }),
    'undo'
  );
  assert.equal(
    classifyMultiFingerTapGesture({ maxTouches: 3, durationMs: 180, maxMovementPx: 8 }),
    'redo'
  );
  // Long hold or spread swipe (pinch) must not trigger undo/redo
  assert.equal(
    classifyMultiFingerTapGesture({ maxTouches: 2, durationMs: 180, maxMovementPx: 45 }),
    null
  );
  assert.equal(
    classifyMultiFingerTapGesture({ maxTouches: 1, durationMs: 120, maxMovementPx: 2 }),
    null
  );
});

