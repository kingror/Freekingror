export interface KeyboardShortcutItem {
  id: string;
  keys: string[];
  label: string;
  description: string;
}

export interface KeyboardShortcutGroup {
  id: string;
  title: string;
  items: KeyboardShortcutItem[];
}

export const EDITOR_SHORTCUT_GROUPS: KeyboardShortcutGroup[] = [
  {
    id: 'playback',
    title: 'Playback & Navigation',
    items: [
      {
        id: 'play_pause',
        keys: ['Space'],
        label: 'Play / Pause',
        description: 'Toggle timeline preview playback',
      },
      {
        id: 'frame_step',
        keys: ['← / →'],
        label: 'Step 1 Frame',
        description: 'Move playhead backward or forward by 1 frame (30fps)',
      },
      {
        id: 'shuttle_slow',
        keys: ['J'],
        label: 'Slow Play (0.5x)',
        description: 'Play timeline at half speed for precise timing',
      },
      {
        id: 'shuttle_stop',
        keys: ['K'],
        label: 'Pause & Reset Speed',
        description: 'Stop playback and reset shuttle speed to 1x',
      },
      {
        id: 'shuttle_fast',
        keys: ['L'],
        label: 'Fast Shuttle',
        description: 'Cycle forward playback speed (1x → 1.5x → 2x)',
      },
    ],
  },
  {
    id: 'timeline',
    title: 'Timeline Editing & Scrolling',
    items: [
      {
        id: 'split_clip',
        keys: ['S'],
        label: 'Split Clip',
        description: 'Split selected clip at the current playhead position',
      },
      {
        id: 'add_marker',
        keys: ['M'],
        label: 'Add Marker',
        description: 'Drop a beat or chapter marker at the playhead',
      },
      {
        id: 'delete_clip',
        keys: ['Delete / Backspace'],
        label: 'Delete Clip(s)',
        description: 'Remove selected clip or multi-selection from timeline',
      },
      {
        id: 'seek_on_clip',
        keys: ['Double-Click Clip'],
        label: 'Jump to Clip Part',
        description: 'Move playhead directly to the clicked timestamp inside any clip',
      },
      {
        id: 'wheel_scroll',
        keys: ['Wheel / Shift + Wheel'],
        label: 'Scroll Across Clips',
        description: 'Scroll horizontally along zoomed clips to reach any edit point',
      },
    ],
  },
  {
    id: 'history_clipboard',
    title: 'History, Clipboard & Selection',
    items: [
      {
        id: 'undo',
        keys: ['Ctrl / ⌘', 'Z'],
        label: 'Undo',
        description: 'Revert the previous timeline or track change',
      },
      {
        id: 'redo',
        keys: ['Ctrl / ⌘', 'Shift', 'Z'],
        label: 'Redo',
        description: 'Re-apply an undone edit (or press Ctrl / ⌘ + Y)',
      },
      {
        id: 'copy_clip',
        keys: ['Ctrl / ⌘', 'C'],
        label: 'Copy Clip',
        description: 'Copy the currently selected clip to clipboard',
      },
      {
        id: 'paste_clip',
        keys: ['Ctrl / ⌘', 'V'],
        label: 'Paste Clip',
        description: 'Insert copied clip at the current playhead time',
      },
      {
        id: 'multi_select',
        keys: ['Ctrl / ⌘', 'Click'],
        label: 'Multi-Select Clips',
        description: 'Add or remove individual clips in the active selection',
      },
    ],
  },
  {
    id: 'workspace',
    title: 'Workspace & Dialogs',
    items: [
      {
        id: 'toggle_shortcuts',
        keys: ['?'],
        label: 'Keyboard Shortcuts',
        description: 'Open or close this shortcuts reference dialog',
      },
      {
        id: 'close_modal',
        keys: ['Esc'],
        label: 'Dismiss Dialog',
        description: 'Close active confirmation or shortcuts overlay',
      },
    ],
  },
];

export function filterShortcutGroups(
  query: string,
  groups: KeyboardShortcutGroup[] = EDITOR_SHORTCUT_GROUPS
): KeyboardShortcutGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.keys.some((k) => k.toLowerCase().includes(q))
      ),
    }))
    .filter((group) => group.items.length > 0);
}
