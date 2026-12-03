import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Globe,
  HardDrive,
  History,
  Palette,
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
import {
  STUDIO_LANGUAGES,
  STUDIO_THEMES,
  formatStudioString,
  getStudioLanguageOption,
  getStudioStrings,
  getStudioThemeOption,
  type StudioLanguageId,
  type StudioThemeId,
} from '../engine/studioPreferences';
import type { MediaAsset } from '../types/editor';

export type SettingsTab = 'storage' | 'autosave' | 'appearance';

interface SettingsStorageModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  studioTheme: StudioThemeId;
  studioLanguage: StudioLanguageId;
  onChangeTheme: (themeId: StudioThemeId) => void;
  onChangeLanguage: (languageId: StudioLanguageId) => void;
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
  studioTheme,
  studioLanguage,
  onChangeTheme,
  onChangeLanguage,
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

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const t = getStudioStrings(studioLanguage);
  const langOption = getStudioLanguageOption(studioLanguage);
  const activeTheme = getStudioThemeOption(studioTheme);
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
      dir={langOption.dir}
      data-rorn-theme={studioTheme}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-storage-modal-title"
      data-testid="settings-storage-modal"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: activeTheme.surfaceHex,
          borderColor: activeTheme.borderColor,
          color: activeTheme.textPrimaryHex,
        }}
        className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div
          style={{ borderColor: activeTheme.borderColor }}
          className="shrink-0 px-5 py-4 border-b flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              style={{
                borderColor: activeTheme.borderColor,
                backgroundColor: activeTheme.cardHex,
              }}
              className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
            >
              <HardDrive
                className="w-4.5 h-4.5"
                style={{ color: activeTheme.accentCyanHex }}
              />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-storage-modal-title"
                className="text-base font-semibold truncate"
                style={{ color: activeTheme.textPrimaryHex }}
              >
                {t.studioSettingsTitle}
              </h2>
              <p
                className="text-[11px] truncate"
                style={{ color: activeTheme.textMutedHex }}
              >
                {t.studioSettingsSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="close-settings-modal-btn"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs (Clean: Storage & Cache, Auto-Save, Theme & Language — Zero Watermark UI) */}
        <div
          role="tablist"
          aria-label={t.studioSettingsTitle}
          style={{
            backgroundColor: activeTheme.bgHex,
            borderColor: activeTheme.borderColor,
          }}
          className="shrink-0 px-5 pt-2.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'appearance'}
            data-testid="settings-tab-appearance"
            onClick={() => setActiveTab('appearance')}
            style={
              activeTab === 'appearance'
                ? {
                    borderBottomColor: activeTheme.accentCyanHex,
                    color: activeTheme.accentCyanHex,
                  }
                : undefined
            }
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'appearance'
                ? 'bg-white/[0.04]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>{t.tabAppearance}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'storage'}
            data-testid="settings-tab-storage"
            onClick={() => setActiveTab('storage')}
            style={
              activeTab === 'storage'
                ? {
                    borderBottomColor: activeTheme.accentCyanHex,
                    color: activeTheme.accentCyanHex,
                  }
                : undefined
            }
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'storage'
                ? 'bg-white/[0.04]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.tabStorage}</span>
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
            <span>
              {t.tabAutoSave} ({snapshots.length})
            </span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5 space-y-4">
          {activeTab === 'appearance' && (
            <div className="space-y-4" data-testid="settings-appearance-panel">
              {/* App Theme Selection */}
              <div
                style={{
                  backgroundColor: activeTheme.cardHex,
                  borderColor: activeTheme.borderColor,
                }}
                className="rounded-xl border p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4" style={{ color: activeTheme.accentCyanHex }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: activeTheme.textPrimaryHex }}>
                      {t.appThemeSection}
                    </div>
                    <div className="text-[11px]" style={{ color: activeTheme.textMutedHex }}>
                      {t.appThemeSectionSub}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {STUDIO_THEMES.map((opt) => {
                    const selected = opt.id === studioTheme;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`settings-theme-option-${opt.id}`}
                        aria-pressed={selected}
                        onClick={() => onChangeTheme(opt.id)}
                        style={{
                          backgroundColor: opt.bgHex,
                          borderColor: selected ? opt.accentCyanHex : 'rgba(255,255,255,0.14)',
                        }}
                        className="rounded-xl border p-3 text-start transition-all hover:brightness-110 flex flex-col justify-between gap-2 min-h-[82px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{ backgroundColor: opt.accentCyanHex }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{ backgroundColor: opt.accentBlueHex }}
                            />
                          </div>
                          {selected && (
                            <Check className="w-3.5 h-3.5" style={{ color: opt.accentCyanHex }} />
                          )}
                        </div>
                        <div>
                          <div
                            className="text-xs font-bold"
                            style={{ color: selected ? opt.accentCyanHex : opt.textPrimaryHex }}
                          >
                            {t[opt.labelKey]}
                          </div>
                          <div className="text-[10px] mt-0.5" style={{ color: opt.textMutedHex }}>
                            {t[opt.subtitleKey]}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6-Language Selection + Arabic RTL */}
              <div
                style={{
                  backgroundColor: activeTheme.cardHex,
                  borderColor: activeTheme.borderColor,
                }}
                className="rounded-xl border p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4" style={{ color: activeTheme.accentBlueHex }} />
                    <div>
                      <div className="text-xs font-semibold" style={{ color: activeTheme.textPrimaryHex }}>
                        {t.appLanguageSection}
                      </div>
                      <div className="text-[11px]" style={{ color: activeTheme.textMutedHex }}>
                        {t.appLanguageSectionSub}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {STUDIO_LANGUAGES.map((lang) => {
                    const selected = lang.id === studioLanguage;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        data-testid={`settings-language-option-${lang.id}`}
                        aria-pressed={selected}
                        onClick={() => onChangeLanguage(lang.id)}
                        style={{
                          backgroundColor: selected ? activeTheme.bgHex : activeTheme.surfaceHex,
                          borderColor: selected
                            ? activeTheme.accentCyanHex
                            : 'rgba(255,255,255,0.12)',
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{
                              backgroundColor: selected
                                ? activeTheme.accentCyanHex
                                : activeTheme.cardHex,
                              color: selected ? '#000000' : activeTheme.accentBlueHex,
                            }}
                            className="text-[10px] font-mono-tabular font-bold px-1.5 py-0.5 rounded"
                          >
                            {lang.badgeCode}
                          </span>
                          <span
                            className="text-xs font-semibold truncate"
                            style={{
                              color: selected
                                ? activeTheme.accentCyanHex
                                : activeTheme.textPrimaryHex,
                            }}
                          >
                            {lang.nativeName}
                          </span>
                        </div>
                        {lang.dir === 'rtl' && (
                          <span className="text-[9px] font-mono-tabular px-1 py-0.5 rounded border border-cyan-400/40 text-cyan-300 shrink-0">
                            RTL
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {langOption.dir === 'rtl' && (
                  <p
                    className="text-[11px] font-medium px-3 py-2 rounded-lg border"
                    style={{
                      borderColor: activeTheme.borderColor,
                      backgroundColor: activeTheme.bgHex,
                      color: activeTheme.accentCyanHex,
                    }}
                  >
                    {t.rtlActiveNote}
                  </p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-4" data-testid="settings-storage-panel">
              <div className="grid grid-cols-3 gap-2.5">
                <div
                  style={{
                    backgroundColor: activeTheme.cardHex,
                    borderColor: activeTheme.borderColor,
                  }}
                  className="rounded-xl border p-3"
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: activeTheme.textMutedHex }}>
                    {t.proxies720p}
                  </div>
                  <div
                    data-testid="cache-proxy-count"
                    className="mt-1 text-lg font-mono-tabular font-bold"
                    style={{ color: activeTheme.accentCyanHex }}
                  >
                    {cacheStats.proxyCount}
                  </div>
                  <div className="text-[11px] font-mono-tabular" style={{ color: activeTheme.textMutedHex }}>
                    {formatStorageBytes(cacheStats.proxyTotalBytes)}
                  </div>
                </div>
                <div
                  style={{
                    backgroundColor: activeTheme.cardHex,
                    borderColor: activeTheme.borderColor,
                  }}
                  className="rounded-xl border p-3"
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: activeTheme.textMutedHex }}>
                    {t.cachedMedia}
                  </div>
                  <div
                    data-testid="cache-elements-count"
                    className="mt-1 text-lg font-mono-tabular font-bold"
                    style={{ color: activeTheme.textPrimaryHex }}
                  >
                    {cacheStats.cachedImages + cacheStats.cachedVideos}
                  </div>
                  <div className="text-[11px]" style={{ color: activeTheme.textMutedHex }}>
                    {cacheStats.cachedVideos} video · {cacheStats.cachedImages} img
                  </div>
                </div>
                <div
                  style={{
                    backgroundColor: activeTheme.cardHex,
                    borderColor: activeTheme.borderColor,
                  }}
                  className="rounded-xl border p-3"
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: activeTheme.textMutedHex }}>
                    {t.estTempSpace}
                  </div>
                  <div className="mt-1 text-lg font-mono-tabular font-bold text-amber-300">
                    {formatStorageBytes(cacheStats.estimatedTotalBytes)}
                  </div>
                  <div className="text-[11px]" style={{ color: activeTheme.textMutedHex }}>
                    {t.reclaimable}
                  </div>
                </div>
              </div>

              {/* Explicit Warning Before Clearing */}
              <div
                data-testid="clear-cache-warning"
                className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 flex items-start gap-3"
              >
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-amber-100/95 leading-relaxed">
                  <p className="font-semibold text-amber-200">{t.cacheWarningTitle}</p>
                  <p className="text-amber-100/80">{t.cacheWarningBody}</p>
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
                  <span>{t.clearTemporaryCache}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'autosave' && (
            <div className="space-y-4" data-testid="settings-autosave-panel">
              <div
                style={{
                  backgroundColor: activeTheme.cardHex,
                  borderColor: activeTheme.borderColor,
                }}
                className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: activeTheme.textPrimaryHex }}>
                    <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {formatStudioString(t.autoSaveActiveTitle, {
                        sec: Math.round(AUTO_SAVE_INTERVAL_MS / 1000),
                      })}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: activeTheme.textMutedHex }}>
                    {lastSavedAt
                      ? formatStudioString(t.autoSaveLastSaved, {
                          time: formatProjectDateTime(lastSavedAt),
                        })
                      : t.autoSaveDefaultSub}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="manual-snapshot-btn"
                    onClick={onSaveSnapshotNow}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                  >
                    {t.saveSnapshotNow}
                  </button>
                  {snapshots.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearSnapshots}
                      className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-zinc-300"
                    >
                      {t.clear}
                    </button>
                  )}
                </div>
              </div>

              {snapshots.length === 0 ? (
                <div
                  style={{
                    backgroundColor: activeTheme.cardHex,
                    borderColor: activeTheme.borderColor,
                    color: activeTheme.textMutedHex,
                  }}
                  className="rounded-xl border border-dashed p-8 text-center text-xs"
                >
                  {t.noSnapshotsYet}
                </div>
              ) : (
                <div className="space-y-2">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      data-testid={`autosave-snapshot-${snap.id}`}
                      style={{
                        backgroundColor: activeTheme.cardHex,
                        borderColor: activeTheme.borderColor,
                      }}
                      className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: activeTheme.textPrimaryHex }}>
                          {snap.title}
                        </div>
                        <div className="text-[11px] font-mono-tabular" style={{ color: activeTheme.textMutedHex }}>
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
                        <span>{t.restore}</span>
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
