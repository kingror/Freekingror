import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_SAVE_INTERVAL_MS,
  captureCanvasThumbnailDataUrl,
  clearAutoSaveSnapshots,
  computeProjectProgress,
  computeThumbnailDimensions,
  createNewBlankProjectRecord,
  createSeedDemoProject,
  deleteSavedProject,
  formatProjectDateTime,
  loadAutoSaveSnapshots,
  savePeriodicAutoSaveSnapshot,
  upsertSavedProject,
} from './projectStorage';
import { INITIAL_TRACKS } from './sampleProject';

test('computeProjectProgress scales cleanly from blank project to graded exported project', () => {
  const blankPct = computeProjectProgress({
    clips: [],
    tracks: INITIAL_TRACKS,
    playhead: 0,
    exportedCount: 0,
  });
  assert.equal(blankPct, 10);

  const demo = createSeedDemoProject(1_700_000_000_000);
  assert.equal(demo.progressPct, 90);

  const exportedPct = computeProjectProgress({
    clips: demo.clips,
    tracks: demo.tracks,
    playhead: demo.playhead,
    exportedCount: 1,
  });
  assert.equal(exportedPct, 100);
});

test('upsertSavedProject, createNewBlankProjectRecord, and deleteSavedProject maintain sorted list', () => {
  const demo = createSeedDemoProject(1_700_000_000_000);
  const fresh = createNewBlankProjectRecord([demo], 1_700_001_000_000);
  assert.equal(fresh.clips.length, 0);
  assert.equal(fresh.progressPct, 10);

  const listAfterAdd = upsertSavedProject(fresh, [demo]);
  assert.equal(listAfterAdd.length, 2);
  assert.equal(listAfterAdd[0].id, fresh.id);

  const listAfterDelete = deleteSavedProject(demo.id, listAfterAdd);
  assert.equal(listAfterDelete.length, 1);
  assert.equal(listAfterDelete[0].id, fresh.id);
});

test('formatProjectDateTime returns readable date and time string', () => {
  const label = formatProjectDateTime(1_700_000_000_000);
  assert.ok(label.includes('·'));
  assert.ok(label.length > 8);
});

test('computeThumbnailDimensions preserves aspect ratio within maxWidth and captureCanvasThumbnailDataUrl handles null safely', () => {
  assert.deepEqual(computeThumbnailDimensions(960, 540, 320), { width: 320, height: 180 });
  assert.deepEqual(computeThumbnailDimensions(540, 960, 320), { width: 320, height: 569 });
  assert.deepEqual(computeThumbnailDimensions(240, 240, 320), { width: 240, height: 240 });
  assert.equal(captureCanvasThumbnailDataUrl(null), undefined);
});

test('30-second periodic background auto-save snapshots persist and clear cleanly', () => {
  assert.equal(AUTO_SAVE_INTERVAL_MS, 30_000);
  const demo = createSeedDemoProject(1_700_000_000_000);
  const snaps = savePeriodicAutoSaveSnapshot({
    projectId: demo.id,
    title: demo.title,
    aspectRatio: demo.aspectRatio,
    tracks: demo.tracks,
    clips: demo.clips,
    markers: demo.markers,
    playhead: demo.playhead,
    savedAt: 1_700_000_030_000,
    reason: 'periodic-30s',
  });
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].reason, 'periodic-30s');
  assert.equal(snaps[0].projectId, demo.id);
  // In Node without window.localStorage, loadAutoSaveSnapshots degrades cleanly to empty array
  assert.deepEqual(loadAutoSaveSnapshots(demo.id), []);
  assert.deepEqual(clearAutoSaveSnapshots(demo.id), []);
});


