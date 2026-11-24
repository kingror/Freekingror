import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveProjectRecord,
  createProjectZipBytes,
  deleteArchivedProject,
  formatArchiveSavings,
  parseProjectZipBytes,
  sanitizeArchiveFilename,
  unarchiveProjectRecord,
  upsertArchivedProject,
} from './projectArchive';
import { createSeedDemoProject } from './projectStorage';
import { createProjectFromTemplate } from './projectTemplates';

test('createProjectZipBytes produces a valid PKZIP DEFLATE archive and compresses project JSON', () => {
  const demo = createSeedDemoProject(1_700_000_000_000);
  const { zipBytes, originalBytes, filename } = createProjectZipBytes(demo, 1_700_000_001_000);

  // Check PK\x03\x04 local file header signature
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
  assert.ok(zipBytes.byteLength < originalBytes, 'DEFLATE ZIP must be smaller than raw JSON');
  assert.equal(filename, 'golden-horizon-reel.rorn.zip');
});

test('archiveProjectRecord and unarchiveProjectRecord roundtrip tracks, clips, groups, and markers losslessly', () => {
  const corporate = createProjectFromTemplate('corporate_promo', [], 1_700_000_000_000, 'Archive Test Reel');
  const archived = archiveProjectRecord(corporate, 1_700_000_010_000);

  assert.equal(archived.id, corporate.id);
  assert.equal(archived.title, 'Archive Test Reel');
  assert.equal(archived.zipFilename, 'archive-test-reel.rorn.zip');
  assert.ok(archived.zipBytes > 0 && archived.zipBytes < archived.originalBytes);

  const savings = formatArchiveSavings(archived.originalBytes, archived.zipBytes);
  assert.ok(savings.ratioPct > 20);
  assert.ok(savings.label.includes('smaller'));

  const restored = unarchiveProjectRecord(archived, 1_700_000_020_000);
  assert.equal(restored.id, corporate.id);
  assert.equal(restored.title, corporate.title);
  assert.equal(restored.aspectRatio, corporate.aspectRatio);
  assert.equal(restored.tracks.length, corporate.tracks.length);
  assert.equal(restored.clips.length, corporate.clips.length);
  assert.equal(restored.markers.length, corporate.markers.length);
  assert.equal(restored.groups?.length, corporate.groups?.length);
  assert.equal(restored.updatedAt, 1_700_000_020_000);
});

test('parseProjectZipBytes throws descriptive error on corrupted or invalid ZIP data', () => {
  assert.throws(() => parseProjectZipBytes(new Uint8Array([])), /Invalid or empty/);
  assert.throws(() => parseProjectZipBytes(new Uint8Array([1, 2, 3, 4, 5])), /decompress/i);
});

test('sanitizeArchiveFilename handles spaces, punctuation, and empty titles', () => {
  assert.equal(sanitizeArchiveFilename('  My Summer Vlog #2!  '), 'my-summer-vlog-2.rorn.zip');
  assert.equal(sanitizeArchiveFilename('   '), 'rorn-project.rorn.zip');
});

test('upsertArchivedProject and deleteArchivedProject maintain sorted archive list cleanly', () => {
  const p1 = archiveProjectRecord(createSeedDemoProject(1_700_000_000_000), 100);
  const p2 = archiveProjectRecord(
    createProjectFromTemplate('tiktok_vlog', [], 1_700_000_005_000),
    300
  );
  const added = upsertArchivedProject(p2, upsertArchivedProject(p1, []));
  assert.equal(added.length, 2);
  assert.equal(added[0].id, p2.id);

  const afterDelete = deleteArchivedProject(p2.id, added);
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].id, p1.id);
});
