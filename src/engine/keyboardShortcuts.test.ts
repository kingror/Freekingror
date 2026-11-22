import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_SHORTCUT_GROUPS, filterShortcutGroups } from './keyboardShortcuts';

test('EDITOR_SHORTCUT_GROUPS includes essential editing hotkeys and filterShortcutGroups filters cleanly', () => {
  const allIds = EDITOR_SHORTCUT_GROUPS.flatMap((g) => g.items.map((i) => i.id));
  for (const required of ['undo', 'redo', 'split_clip', 'delete_clip', 'play_pause', 'add_marker']) {
    assert.ok(allIds.includes(required), `Missing shortcut ${required}`);
  }

  assert.equal(filterShortcutGroups('').length, EDITOR_SHORTCUT_GROUPS.length);

  const splitMatches = filterShortcutGroups('split');
  assert.equal(splitMatches.length, 1);
  assert.equal(splitMatches[0].items[0].id, 'split_clip');

  const ctrlMatches = filterShortcutGroups('ctrl');
  assert.ok(ctrlMatches.some((g) => g.items.some((i) => i.id === 'undo')));
  assert.ok(ctrlMatches.some((g) => g.items.some((i) => i.id === 'redo')));

  assert.equal(filterShortcutGroups('nonexistent_xyz').length, 0);
});
