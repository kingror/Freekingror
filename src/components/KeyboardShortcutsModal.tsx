import React, { useEffect, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { filterShortcutGroups } from '../engine/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const groups = filterShortcutGroups(query);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      data-testid="keyboard-shortcuts-modal"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-white/10 bg-[#11141C] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Keyboard className="w-4.5 h-4.5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2
                id="keyboard-shortcuts-title"
                className="text-base font-semibold text-white truncate"
              >
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-zinc-400">
                Press <kbd className="px-1 py-0.5 rounded bg-white/10 text-zinc-200 font-mono-tabular">?</kbd> anytime in the editor to toggle this guide
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-shortcuts-modal-btn"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Filter */}
        <div className="shrink-0 px-5 py-3 border-b border-white/10 bg-[#0D1017]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-testid="shortcuts-search-input"
              aria-label="Filter keyboard shortcuts"
              placeholder="Search shortcuts (e.g. Undo, Split, Space, Delete)..."
              className="w-full h-9 rounded-lg border border-white/10 bg-[#141824] pl-8 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-sky-400/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear shortcut filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Shortcut Groups Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5 space-y-5">
          {groups.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              No shortcuts match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {groups.map((group) => (
                <section
                  key={group.id}
                  data-testid={`shortcut-group-${group.id}`}
                  className="rounded-xl border border-white/10 bg-[#0B0E14] p-3.5 space-y-2.5"
                >
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    {group.title}
                  </h3>
                  <ul className="divide-y divide-white/5">
                    {group.items.map((item) => (
                      <li
                        key={item.id}
                        className="py-2 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-100">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-zinc-400 leading-snug">
                            {item.description}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end pt-0.5">
                          {item.keys.map((k, idx) => (
                            <React.Fragment key={`${item.id}-${k}-${idx}`}>
                              {idx > 0 && (
                                <span className="text-[10px] text-zinc-500">+</span>
                              )}
                              <kbd className="px-1.5 py-0.5 rounded-md border border-white/15 bg-[#171C28] text-[10px] font-mono-tabular font-semibold text-amber-300 shadow-xs whitespace-nowrap">
                                {k}
                              </kbd>
                            </React.Fragment>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3 border-t border-white/10 bg-[#0D1017] flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-400">
            Shortcuts pause automatically while typing in text fields
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] px-4 rounded-lg bg-sky-500 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
