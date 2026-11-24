import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATE_CATEGORIES,
  VIDEO_PROJECT_TEMPLATES,
  buildTemplatePreviewData,
  createProjectFromTemplate,
  filterProjectTemplates,
} from './projectTemplates';

test('VIDEO_PROJECT_TEMPLATES exposes TikTok Vlog, YouTube Short, Corporate Promo, and more presets', () => {
  const names = VIDEO_PROJECT_TEMPLATES.map((t) => t.name);
  assert.ok(names.includes('TikTok Vlog'));
  assert.ok(names.includes('YouTube Short'));
  assert.ok(names.includes('Corporate Promo'));
  assert.ok(VIDEO_PROJECT_TEMPLATES.length >= 6);
  assert.ok(TEMPLATE_CATEGORIES.includes('All'));
  assert.ok(TEMPLATE_CATEGORIES.includes('Social'));
  assert.ok(TEMPLATE_CATEGORIES.includes('Business'));
});

test('every project template instantiates a valid multi-track timeline with clips, tracks, and markers', () => {
  for (const tpl of VIDEO_PROJECT_TEMPLATES) {
    const project = createProjectFromTemplate(tpl.id, [], 1_700_000_000_000);
    assert.equal(project.aspectRatio, tpl.aspectRatio);
    assert.equal(project.title, tpl.name);
    assert.ok(project.tracks.length >= 4, `${tpl.name} should have at least 4 tracks`);
    assert.ok(project.clips.length >= 4, `${tpl.name} should have at least 4 dummy clips`);
    assert.ok(project.markers.length >= 3, `${tpl.name} should have at least 3 timeline markers`);
    assert.ok(project.durationSec > 0, `${tpl.name} duration should be > 0`);
    assert.equal(project.clipCount, project.clips.length);

    const trackIds = new Set(project.tracks.map((t) => t.id));
    for (const clip of project.clips) {
      assert.ok(
        trackIds.has(clip.trackId),
        `clip ${clip.id} trackId ${clip.trackId} must exist in ${tpl.name} tracks`
      );
      assert.ok(clip.startTime >= 0);
      assert.ok(clip.duration > 0);
    }

    for (const marker of project.markers) {
      assert.ok(marker.time >= 0);
      assert.ok(marker.label.length > 0);
    }
  }
});

test('createProjectFromTemplate generates unique IDs, numbered titles, and honors customTitle', () => {
  const first = createProjectFromTemplate('tiktok_vlog', [], 1_700_000_000_000);
  const second = createProjectFromTemplate('tiktok_vlog', [first], 1_700_000_005_000);
  const custom = createProjectFromTemplate(
    'corporate_promo',
    [first, second],
    1_700_000_010_000,
    '  Q4 Product Showcase  '
  );
  assert.notEqual(first.id, second.id);
  assert.equal(first.title, 'TikTok Vlog');
  assert.equal(second.title, 'TikTok Vlog 2');
  assert.equal(custom.title, 'Q4 Product Showcase');
});

test('buildTemplatePreviewData builds aspect-aware preview tracks, clips, markers, and suggestedTitle', () => {
  const existing = [createProjectFromTemplate('tiktok_vlog', [], 1_700_000_000_000)];
  const preview = buildTemplatePreviewData('tiktok_vlog', existing);
  assert.equal(preview.template.id, 'tiktok_vlog');
  assert.equal(preview.suggestedTitle, 'TikTok Vlog 2');
  assert.ok(preview.durationSec >= 14);
  assert.ok(preview.tracks.length >= 4);
  assert.ok(preview.clips.length >= 6);
  assert.ok(preview.markers.length >= 3);
});

test('filterProjectTemplates filters cleanly by category and search query', () => {
  const businessOnly = filterProjectTemplates(VIDEO_PROJECT_TEMPLATES, 'Business', '');
  assert.ok(businessOnly.some((t) => t.id === 'corporate_promo'));
  assert.ok(businessOnly.every((t) => t.category === 'Business'));

  const youtubeSearch = filterProjectTemplates(VIDEO_PROJECT_TEMPLATES, 'All', 'youtube');
  assert.equal(youtubeSearch.length, 1);
  assert.equal(youtubeSearch[0].id, 'youtube_short');

  const noMatches = filterProjectTemplates(VIDEO_PROJECT_TEMPLATES, 'Cinema', 'tiktok');
  assert.equal(noMatches.length, 0);
});
