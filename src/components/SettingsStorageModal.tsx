import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  History,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeTemporaryCacheStats,
  formatStorageBytes,
} from '../engine/permissionsManager';
import {
  AUTO_SAVE_INTERVAL_MS,
  formatProjectDateTime,
  type AutoSaveSnapshotRecord,
} from '../engine/projectStorage';
import type { MediaAsset } from '../types/editor';

export type SettingsTab = 'storage' | 'autosave';

interface SettingsStorageModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  assets: MediaAsset[];
  mediaCacheStats: {
    imageCount: number;
    videoCount: number;
    failedVideoCount: number;
    offscreenCanvasCount?: number;
  };
  onClearTemporaryCache: () => {
    clearedImages: number;
    clearedVideos: number;
    revokedProxies: number;
    freedBytes: number;
  };
  snapshots: AutoSaveSnapshotRecord[];
  lastSavedAt: number | null;
  onSaveSnapshotNow: () => void;
  onRestoreSnapshot: (snapshot: AutoSaveSnapshotRecord) => void;
  onClearSnapshots: () => void;
}

export const SettingsStorageModal: React.FC<SettingsStorageModalProps> = ({
  open,
  initialTab = 'storage',
  onClose,
  assets,
  mediaCacheStats,
  onClearTemporaryCache,
  snapshots,
  lastSavedAt,
  onSaveSnapshotNow,
  onRestoreSnapshot,
  onClearSnapshots,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [cacheClearFeedback, setCacheClearFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setCacheClearFeedback(null);
  }, [open, initialTab]);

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

  const cacheStats = computeTemporaryCacheStats({ assets, mediaCacheStats });

  const handleClearCache = () => {
    const res = onClearTemporaryCache();
    setCacheClearFeedback(
      `Cleared ${res.revokedProxies} proxy URL${res.revokedProxies === 1 ? '' : 's'} and ${
        res.clearedImages + res.clearedVideos
      } cached media elements (${formatStorageBytes(res.freedBytes)} freed).`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-storage-modal-title"
      data-testid="settings-storage-modal"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-white/10 bg-[#10131B] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <HardDrive className="w-4.5 h-4.5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-storage-modal-title"
                className="text-base font-semibold text-white truncate"
              >
                Storage &amp; Auto-Save
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Temporary proxy cache cleanup &amp; 30s local project snapshots
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-settings-modal-btn"
            onClick={onClose}
            aria-label="Close Settings"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="shrink-0 px-5 pt-2.5 border-b border-white/10 bg-[#0D1017] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            data-testid="settings-tab-storage"
            onClick={() => setActiveTab('storage')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'storage'
                ? 'border-cyan-400 text-cyan-200 bg-white/[0.04]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Storage &amp; Cache</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-autosave"
            onClick={() => setActiveTab('autosave')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'autosave'
                ? 'border-amber-400 text-amber-200 bg-white/[0.04]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Auto-Save ({snapshots.length})</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5 space-y-4">
          {activeTab === 'storage' && (
            <div className="space-y-4" data-testid="settings-storage-panel">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    720p Proxies
                  </div>
                  <div
                    data-testid="cache-proxy-count"
                    className="mt-1 text-lg font-mono-tabular font-bold text-cyan-300"
                  >
                    {cacheStats.proxyCount}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-zinc-400">
                    {formatStorageBytes(cacheStats.proxyTotalBytes)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Cached Media
                  </div>
                  <div
                    data-testid="cache-elements-count"
                    className="mt-1 text-lg font-mono-tabular font-bold text-white"
                  >
                    {cacheStats.cachedImages + cacheStats.cachedVideos}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {cacheStats.cachedVideos} video · {cacheStats.cachedImages} img
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Est. Temp Space
                  </div>
                  <div className="mt-1 text-lg font-mono-tabular font-bold text-amber-300">
                    {formatStorageBytes(cacheStats.estimatedTotalBytes)}
                  </div>
                  <div className="text-[11px] text-zinc-400">Reclaimable</div>
                </div>
              </div>

              {/* Explicit Warning Before Clearing */}
              <div
                data-testid="clear-cache-warning"
                className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 flex items-start gap-3"
              >
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-amber-100/95 leading-relaxed">
                  <p className="font-semibold text-amber-200">
                    Warning before clearing temporary cache
                  </p>
                  <p className="text-amber-100/80">
                    Clearing the temporary cache revokes generated 720p proxy blob URLs and unloads
                    cached media elements from memory to free up device storage space. Your original
                    timeline clips and project saves stay safe, though proxies may need to re-generate
                    automatically for smooth playback if needed.
                  </p>
                </div>
              </div>

              {cacheClearFeedback && (
                <div
                  data-testid="clear-cache-feedback"
                  className="rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-200"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{cacheClearFeedback}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-testid="clear-temp-cache-btn"
                  onClick={handleClearCache}
                  className="min-h-[40px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white flex items-center gap-2 shadow-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear Temporary Cache</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'autosave' && (
            <div className="space-y-4" data-testid="settings-autosave-panel">
              <div className="rounded-xl border border-amber-400/25 bg-[#0A0D13] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      Background Auto-Save Active ({Math.round(AUTO_SAVE_INTERVAL_MS / 1000)}s interval)
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {lastSavedAt
                      ? `Last saved: ${formatProjectDateTime(lastSavedAt)}`
                      : 'Automatically writes snapshots to local storage every 30 seconds'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="manual-snapshot-btn"
                    onClick={onSaveSnapshotNow}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                  >
                    Save Snapshot Now
                  </button>
                  {snapshots.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearSnapshots}
                      className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-zinc-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {snapshots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0D13] p-8 text-center text-xs text-zinc-400">
                  No 30-second periodic snapshots recorded yet. Keep editing or click{' '}
                  <strong className="text-amber-300">Save Snapshot Now</strong>.
                </div>
              ) : (
                <div className="space-y-2">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      data-testid={`autosave-snapshot-${snap.id}`}
                      className="rounded-xl border border-white/10 bg-[#0A0D13] px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {snap.title}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-zinc-400">
                          {formatProjectDateTime(snap.savedAt)} · {snap.clips.length} clips ·{' '}
                          {snap.durationSec.toFixed(1)}s ·{' '}
                          {snap.reason === 'periodic-30s' ? '30s auto' : 'manual'}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`restore-snapshot-${snap.id}`}
                        onClick={() => {
                          onRestoreSnapshot(snap);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-xs font-semibold text-cyan-200 flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
