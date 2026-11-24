import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOCIAL_EXPORT_PRESETS,
  findMatchingSocialPresetId,
} from './exportPresets';
import { estimateExportSizeMB, getRealExportCapabilities } from './exporter';

test('SOCIAL_EXPORT_PRESETS includes TikTok 9:16, Mobile HEVC H.265, YouTube 16:9, and Instagram 1:1', () => {
  const byId = new Map(SOCIAL_EXPORT_PRESETS.map((p) => [p.id, p]));
  assert.equal(byId.get('tiktok')?.aspectRatio, '9:16');
  assert.equal(byId.get('mobile_hevc')?.codec, 'hevc');
  assert.equal(byId.get('mobile_hevc')?.format, 'mp4');
  assert.equal(byId.get('youtube')?.aspectRatio, '16:9');
  assert.equal(byId.get('instagram_square')?.aspectRatio, '1:1');
  assert.ok(SOCIAL_EXPORT_PRESETS.length >= 7);
});

test('findMatchingSocialPresetId matches active aspect ratio and H.265 codec config', () => {
  assert.equal(
    findMatchingSocialPresetId('9:16', { format: 'mp4', resolution: '1080p', fps: 60 }),
    'tiktok'
  );
  assert.equal(
    findMatchingSocialPresetId('9:16', {
      format: 'mp4',
      codec: 'hevc',
      resolution: '1080p',
      fps: 60,
    }),
    'mobile_hevc'
  );
  assert.equal(
    findMatchingSocialPresetId('1:1', { format: 'mp4', resolution: '1080p', fps: 30 }),
    'instagram_square'
  );
  assert.equal(
    findMatchingSocialPresetId('16:9', { format: 'gif', resolution: '480p', fps: 24 }),
    null
  );
});

test('H.265 (HEVC) export estimation reflects mobile compression savings and capabilities label', () => {
  const h264Size = estimateExportSizeMB(20, 16, 'mp4', 'h264');
  const hevcSize = estimateExportSizeMB(20, 16, 'mp4', 'hevc');
  assert.equal(h264Size, 40);
  assert.equal(hevcSize, 26);

  const hevcCaps = getRealExportCapabilities('mp4', 'hevc');
  assert.ok(hevcCaps.activeCodecLabel.includes('H.265'));
});
