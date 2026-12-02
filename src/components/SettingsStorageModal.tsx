import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  HardDrive,
  History,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stamp,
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
import type { WatermarkCorner, WatermarkSettings } from '../engine/watermark';
import type { MediaAsset } from '../types/editor';

export type SettingsTab = 'storage' | 'autosave' | 'watermark';

const CORNER_OPTIONS: Array<{ id: WatermarkCorner; label: string; shortLabel: string }> = [
  { id: 'top-left', label: 'Top Left', shortLabel: 'TL' },
  { id: 'top-right', label: 'Top Right', shortLabel: 'TR' },
  { id: 'bottom-left', label: 'Bottom Left', shortLabel: 'BL' },
  { id: 'bottom-right', label: 'Bottom Right', shortLabel: 'BR' },
];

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
  watermarkSettings: WatermarkSettings;
  showWatermark: boolean;
  watermarkUnlocked: boolean;
  onUpdateWatermarkSettings: (patch: Partial<WatermarkSettings>) => void;
  onUploadCustomWatermark: (file: File) => Promise<void>;
  onResetCustomWatermark: () => void;
  onRequestWatermarkAction: () => void;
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
  watermarkSettings,
  showWatermark,
  watermarkUnlocked,
  onUpdateWatermarkSettings,
  onUploadCustomWatermark,
  onResetCustomWatermark,
  onRequestWatermarkAction,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [cacheClearFeedback, setCacheClearFeedback] = useState<string | null>(null);
  const [watermarkUploadError, setWatermarkUploadError] = useState<string | null>(null);
  const [watermarkUploadSuccess, setWatermarkUploadSuccess] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const customLogoInputRef = useRef<HTMLInputElement>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setCacheClearFeedback(null);
    setWatermarkUploadError(null);
    setWatermarkUploadSuccess(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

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

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWatermarkUploadError(null);
    setWatermarkUploadSuccess(null);
    setIsUploadingLogo(true);
    try {
      await onUploadCustomWatermark(file);
      setWatermarkUploadSuccess(`Applied custom watermark "${file.name}".`);
    } catch (err) {
      setWatermarkUploadError((err as Error).message || 'Could not load watermark image.');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const previewPositionClass =
    watermarkSettings.corner === 'top-left'
      ? 'top-2.5 left-2.5'
      : watermarkSettings.corner === 'bottom-left'
      ? 'bottom-2.5 left-2.5'
      : watermarkSettings.corner === 'bottom-right'
      ? 'bottom-2.5 right-2.5'
      : 'top-2.5 right-2.5';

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
                Studio Settings
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Temporary proxy cache, 30s local snapshots &amp; watermark appearance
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
        <div
          role="tablist"
          aria-label="Studio settings sections"
          className="shrink-0 px-5 pt-2.5 border-b border-white/10 bg-[#0D1017] flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'storage'}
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
            role="tab"
            aria-selected={activeTab === 'autosave'}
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
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'watermark'}
            data-testid="settings-tab-watermark"
            onClick={() => setActiveTab('watermark')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'watermark'
                ? 'border-sky-400 text-sky-200 bg-white/[0.04]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Stamp className="w-3.5 h-3.5" />
            <span>Watermark</span>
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

          {activeTab === 'watermark' && (
            <div className="space-y-4" data-testid="settings-watermark-panel">
              {/* Live Frame Placement & Visibility Preview Card */}
              <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      {!showWatermark ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                      ) : (
                        <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span>
                        {watermarkSettings.customImageDataUrl
                          ? `Custom Logo (${watermarkSettings.customImageName ?? 'Uploaded'})`
                          : 'RORN STUDIO Default Watermark'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {!showWatermark
                        ? 'Currently hidden via Video Ad unlock — click Show Logo to preview placement.'
                        : watermarkUnlocked
                        ? 'Visible on preview & export · Ad removal unlocked'
                        : 'Visible on preview & export · Watch video ad to remove'}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-watermark-visibility-btn"
                    onClick={onRequestWatermarkAction}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      !showWatermark
                        ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {!showWatermark
                      ? 'Show Logo'
                      : watermarkUnlocked
                      ? 'Hide Logo'
                      : 'Watch Ad to Remove'}
                  </button>
                </div>

                {/* Mini 16:9 Live Preview Box */}
                <div
                  data-testid="settings-watermark-live-preview"
                  className="relative w-full aspect-video max-h-40 rounded-lg border border-white/10 bg-gradient-to-br from-[#0F172A] via-[#0B1220] to-[#060911] overflow-hidden"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-25"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
                      backgroundSize: '24px 24px',
                    }}
                  />
                  <span className="absolute inset-0 flex items-center justify-center text-[11px] font-mono-tabular text-zinc-500 select-none">
                    Video Frame Safe Preview · {watermarkSettings.corner} · {watermarkSettings.opacity}%
                  </span>
                  {showWatermark && (
                    <div
                      style={{ opacity: watermarkSettings.opacity / 100 }}
                      className={`absolute ${previewPositionClass} transition-all duration-150 pointer-events-none`}
                    >
                      {watermarkSettings.customImageDataUrl ? (
                        <img
                          src={watermarkSettings.customImageDataUrl}
                          alt="Custom watermark preview"
                          className="h-9 max-w-[120px] object-contain rounded shadow-md"
                        />
                      ) : (
                        <div className="flex items-center gap-1.5 rounded-md border border-cyan-400/70 bg-[#090E1A]/90 px-2.5 py-1 shadow-lg">
                          <span className="w-4 h-4 rounded bg-slate-900 border border-amber-400/80 flex items-center justify-center text-[9px] font-extrabold text-white">
                            R
                          </span>
                          <span className="text-[11px] font-extrabold tracking-wide text-white">
                            RORN <span className="text-sky-400 font-bold">STUDIO</span>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 4-Corner Video Frame Placement Selector */}
              <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Watermark Corner Placement
                  </span>
                  <span className="text-[11px] font-mono-tabular text-cyan-300">
                    {CORNER_OPTIONS.find((c) => c.id === watermarkSettings.corner)?.label}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Watermark corner placement"
                  className="grid grid-cols-2 gap-2"
                >
                  {CORNER_OPTIONS.map((opt) => {
                    const selected = watermarkSettings.corner === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`watermark-corner-${opt.id}`}
                        aria-pressed={selected}
                        onClick={() => onUpdateWatermarkSettings({ corner: opt.id })}
                        className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                          selected
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                            : 'border-white/10 bg-[#121723] text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded border ${
                            selected
                              ? 'border-cyan-400/50 bg-cyan-400/20 text-cyan-100'
                              : 'border-white/10 bg-black/30 text-zinc-400'
                          }`}
                        >
                          {opt.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opacity Slider */}
              <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="watermark-opacity-slider" className="font-semibold text-white">
                    Watermark Opacity
                  </label>
                  <span
                    data-testid="watermark-opacity-value"
                    className="font-mono-tabular font-semibold text-amber-300"
                  >
                    {watermarkSettings.opacity}%
                  </span>
                </div>
                <input
                  id="watermark-opacity-slider"
                  data-testid="watermark-opacity-slider"
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={watermarkSettings.opacity}
                  onChange={(e) =>
                    onUpdateWatermarkSettings({ opacity: Number(e.target.value) })
                  }
                  className="w-full studio-slider"
                />
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-500">
                  <span>10% Subtle</span>
                  <span>55% Balanced</span>
                  <span>100% Solid</span>
                </div>
              </div>

              {/* Custom Watermark Image Uploader */}
              <div className="rounded-xl border border-white/10 bg-[#0A0D13] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Custom Watermark Image
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Upload a transparent PNG, WebP, SVG, or JPEG logo to replace the default RORN STUDIO badge.
                    </p>
                  </div>
                </div>

                <input
                  ref={customLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,image/*"
                  data-testid="watermark-upload-input"
                  aria-label="Upload custom watermark image"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="watermark-upload-btn"
                    disabled={isUploadingLogo}
                    onClick={() => customLogoInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>
                      {isUploadingLogo
                        ? 'Processing Logo...'
                        : watermarkSettings.customImageDataUrl
                        ? 'Replace Custom Image'
                        : 'Upload Custom Logo'}
                    </span>
                  </button>

                  {watermarkSettings.customImageDataUrl && (
                    <button
                      type="button"
                      data-testid="watermark-reset-custom-btn"
                      onClick={() => {
                        setWatermarkUploadError(null);
                        setWatermarkUploadSuccess('Restored default RORN STUDIO logo.');
                        onResetCustomWatermark();
                      }}
                      className="min-h-[38px] px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Reset to Default RORN STUDIO</span>
                    </button>
                  )}
                </div>

                {watermarkSettings.customImageDataUrl && (
                  <div
                    data-testid="watermark-custom-preview-row"
                    className="rounded-lg border border-white/10 bg-[#121723] px-3 py-2 flex items-center gap-3"
                  >
                    <img
                      src={watermarkSettings.customImageDataUrl}
                      alt="Uploaded custom watermark thumbnail"
                      className="w-10 h-10 rounded object-contain bg-black/40 border border-white/10 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">
                        {watermarkSettings.customImageName ?? 'Custom Logo'}
                      </div>
                      <div className="text-[10px] font-mono-tabular text-emerald-300">
                        Active on live preview &amp; video exports
                      </div>
                    </div>
                  </div>
                )}

                {watermarkUploadError && (
                  <p
                    role="alert"
                    data-testid="watermark-upload-error"
                    className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2"
                  >
                    {watermarkUploadError}
                  </p>
                )}

                {watermarkUploadSuccess && !watermarkUploadError && (
                  <p
                    role="status"
                    data-testid="watermark-upload-success"
                    className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{watermarkUploadSuccess}</span>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
