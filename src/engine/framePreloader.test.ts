import test from 'node:test';
import assert from 'node:assert/strict';
import { planAheadOfTimeDecodeTargets } from './framePreloader';
import type { MediaAsset, MediaFormatInfo, TimelineClip, TimelineTrack } from '../types/editor';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  DEFAULT_VFX,
} from './timelineMath';

const BASE_FORMAT: MediaFormatInfo = {
  container: 'MP4',
  extension: 'mp4',
  codecLabel: 'H.264',
  mimeType: 'video/mp4',
  category: 'video',
  nativePlayable: true,
  strategy: 'hardware-direct',
  notes: '',
};

function makeTrack(
  id: string,
  type: TimelineTrack['type'],
  overrides: Partial<TimelineTrack> = {}
): TimelineTrack {
  return {
    id,
    type,
    role: type === 'audio' ? 'music' : 'main',
    label: id,
    muted: false,
    locked: false,
    hidden: false,
    ...overrides,
  };
}

function makeClip(
  id: string,
  trackId: string,
  assetId: string,
  startTime: number,
  duration: number,
  overrides: Partial<TimelineClip> = {}
): TimelineClip {
  return {
    id,
    assetId,
    trackId,
    name: id,
    kind: 'video',
    startTime,
    duration,
    sourceOffset: 0.5,
    speed: 1,
    speedRamp: 'none',
    reversed: false,
    freezeFrame: false,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    colorGrade: { ...DEFAULT_COLOR_GRADE },
    vfx: { ...DEFAULT_VFX },
    chromaKey: { ...DEFAULT_CHROMA_KEY },
    transitionIn: { type: 'none', duration: 0.5 },
    audio: { ...DEFAULT_AUDIO_CONFIG },
    keyframes: [],
    audioKeyframes: [],
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

test('planAheadOfTimeDecodeTargets prioritizes active clips and imminent multi-track clips while ignoring hidden/distant clips', () => {
  const tracks: TimelineTrack[] = [
    makeTrack('v1', 'video'),
    makeTrack('v2', 'overlay'),
    makeTrack('v_hidden', 'overlay', { hidden: true }),
    makeTrack('a1', 'audio'),
  ];
  const assets: MediaAsset[] = [
    {
      id: 'vid1',
      name: 'Vid 1',
      kind: 'video',
      src: 'https://cdn.example/v1.mp4',
      proxySrc: 'blob:p1',
      proxyStatus: 'ready',
      duration: 10,
      width: 1280,
      height: 720,
      sizeBytes: 5_000_000,
      formatInfo: BASE_FORMAT,
    },
    {
      id: 'img2',
      name: 'Img 2',
      kind: 'image',
      src: 'https://cdn.example/i2.png',
      duration: 5,
      width: 1280,
      height: 720,
      sizeBytes: 1_000_000,
      formatInfo: { ...BASE_FORMAT, category: 'image', extension: 'png', mimeType: 'image/png' },
    },
    {
      id: 'vid3',
      name: 'Vid 3',
      kind: 'video',
      src: 'https://cdn.example/v3.mp4',
      duration: 10,
      width: 1280,
      height: 720,
      sizeBytes: 5_000_000,
      formatInfo: BASE_FORMAT,
    },
    {
      id: 'aud1',
      name: 'Aud 1',
      kind: 'audio',
      src: 'blob:aud1',
      duration: 10,
      width: 0,
      height: 0,
      sizeBytes: 2_000_000,
      formatInfo: { ...BASE_FORMAT, category: 'audio', extension: 'wav', mimeType: 'audio/wav' },
    },
  ];
  const clips: TimelineClip[] = [
    makeClip('c_active', 'v1', 'vid1', 0, 4),
    makeClip('c_upcoming_overlay', 'v2', 'img2', 3.2, 3, { kind: 'image', sourceOffset: 0 }),
    makeClip('c_hidden', 'v_hidden', 'vid3', 2.8, 3),
    makeClip('c_far', 'v1', 'vid3', 9.0, 4),
    makeClip('c_audio', 'a1', 'aud1', 0, 10, { kind: 'audio' }),
  ];

  const targets = planAheadOfTimeDecodeTargets({
    playhead: 2.0,
    lookaheadSec: 1.75,
    playbackRate: 1,
    clips,
    tracks,
    assets,
    preferProxy: true,
  });

  assert.equal(targets.length, 2);
  assert.equal(targets[0].clipId, 'c_active');
  assert.equal(targets[0].priority, 0);
  assert.equal(targets[0].src, 'blob:p1');
  assert.equal(targets[0].targetSourceTime, 2.5);

  assert.equal(targets[1].clipId, 'c_upcoming_overlay');
  assert.equal(targets[1].priority, 1);
  assert.equal(targets[1].mediaKind, 'image');
  assert.equal(targets[1].targetSourceTime, 0);
});
