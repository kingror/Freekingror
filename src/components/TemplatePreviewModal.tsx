import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Film,
  Layers,
  Pause,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import type { AspectRatio, TimelineClip, TimelineTrack } from '../types/editor';
import type { SavedProjectRecord } from '../engine/projectStorage';
import { buildTemplatePreviewData } from '../engine/projectTemplates';
import { SAMPLE_IMAGES } from '../engine/sampleProject';
import { DEFAULT_WATERMARK_SETTINGS, type WatermarkSettings } from '../engine/watermark';

interface TemplatePreviewModalProps {
  templateId: string | null;
  existingProjects: SavedProjectRecord[];
  showWatermark?: boolean;
  watermarkSettings?: WatermarkSettings;
  onClose: () => void;
  onConfirmApply: (templateId: string, customTitle?: string) => void;
}

function getPreviewAssetSrc(assetId: string, fallbackSrc: string): string {
  if (assetId === 'asset_city') return SAMPLE_IMAGES.city;
  if (assetId === 'asset_alpine') return SAMPLE_IMAGES.mountain;
  return fallbackSrc;
}

function getAspectBoxStyle(aspectRatio: AspectRatio): React.CSSProperties {
  switch (aspectRatio) {
    case '9:16':
      return { aspectRatio: '9 / 16', height: '272px', maxWidth: '100%' };
    case '4:5':
      return { aspectRatio: '4 / 5', height: '252px', maxWidth: '100%' };
    case '1:1':
      return { aspectRatio: '1 / 1', height: '232px', maxWidth: '100%' };
    case '21:9':
      return { aspectRatio: '21 / 9', width: '100%', maxWidth: '420px' };
    case '16:9':
    default:
      return { aspectRatio: '16 / 9', width: '100%', maxWidth: '390px' };
  }
}

function getTrackBarClass(track: TimelineTrack): string {
  switch (track.type) {
    case 'text':
      return 'bg-amber-400/30 border-amber-300/60 text-amber-100';
    case 'overlay':
      return 'bg-purple-400/30 border-purple-300/60 text-purple-100';
    case 'video':
      return 'bg-cyan-400/30 border-cyan-300/60 text-cyan-100';
    case 'audio':
      return 'bg-emerald-400/25 border-emerald-300/50 text-emerald-100';
    default:
      return 'bg-slate-400/25 border-slate-300/40 text-slate-100';
  }
}

function getLutOverlayClass(lutId: string): string {
  switch (lutId) {
    case 'tealOrange':
      return 'bg-gradient-to-tr from-cyan-950/45 via-transparent to-amber-500/20';
    case 'goldenHour':
      return 'bg-gradient-to-tr from-amber-900/35 via-transparent to-orange-400/20';
    case 'cyberNeon':
      return 'bg-gradient-to-tr from-fuchsia-900/40 via-transparent to-cyan-400/25';
    case 'silverNoir':
      return 'bg-slate-950/35 backdrop-grayscale';
    default:
      return 'bg-gradient-to-t from-black/50 via-transparent to-black/20';
  }
}

export const TemplatePreviewModal: React.FC<TemplatePreviewModalProps> = ({
  templateId,
  existingProjects,
  showWatermark = true,
  watermarkSettings = DEFAULT_WATERMARK_SETTINGS,
  onClose,
  onConfirmApply,
}) => {
  const preview = useMemo(
    () => (templateId ? buildTemplatePreviewData(templateId, existingProjects) : null),
    [templateId, existingProjects]
  );

  const [customTitle, setCustomTitle] = useState('');
  const [previewTime, setPreviewTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

  const previewRef = useRef(preview);
  previewRef.current = preview;

  useEffect(() => {
    const current = previewRef.current;
    if (!templateId || !current) {
      setIsPlaying(false);
      return;
    }
    setCustomTitle(current.suggestedTitle);
    setPreviewTime(current.initialPlayhead);
    setIsPlaying(false);
  }, [templateId]);

  useEffect(() => {
    if (!templateId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [templateId, onClose]);

  useEffect(() => {
    if (!isPlaying || !preview) return;
    lastTickRef.current = performance.now();
    const duration = Math.max(1, preview.durationSec);

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      setPreviewTime((prev) => {
        const next = prev + dt;
        return next >= duration ? 0 : next;
      });
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [isPlaying, preview]);

  if (!templateId || !preview) return null;

  const { template, tracks, clips, markers, durationSec } = preview;
  const activeClips = clips.filter((c) => {
    const end = c.startTime + c.duration;
    return previewTime >= c.startTime && (previewTime < end || Math.abs(previewTime - durationSec) < 0.05 && Math.abs(end - durationSec) < 0.05);
  });

  const mainVideoClip =
    activeClips.find((c) => c.trackId.includes('_v1_') && (c.kind === 'video' || c.kind === 'image')) ??
    clips.find((c) => c.trackId.includes('_v1_') && (c.kind === 'video' || c.kind === 'image')) ??
    clips.find((c) => c.kind === 'video' || c.kind === 'image');
  const overlayVisualClips = activeClips.filter(
    (c) =>
      c.id !== mainVideoClip?.id &&
      !c.trackId.includes('_v1_') &&
      (c.kind === 'image' || c.kind === 'video')
  );
  const emojiClips = activeClips.filter((c) => c.kind === 'emoji' && c.emojiConfig);
  const textClips = activeClips.filter((c) => c.kind === 'text' && c.textConfig);

  const frameImageSrc = mainVideoClip
    ? getPreviewAssetSrc(mainVideoClip.assetId, template.thumbnailSrc)
    : template.thumbnailSrc;
  const playheadPct = Math.min(100, Math.max(0, (previewTime / Math.max(0.1, durationSec)) * 100));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmApply(template.id, customTitle.trim() || preview.suggestedTitle);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-preview-title"
        data-testid="template-preview-modal"
        className="w-full max-w-4xl rounded-2xl border border-cyan-500/25 bg-[#0B101D] text-[#F3F4F6] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#0E1526]">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-cyan-300 uppercase tracking-wider truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Template Preview · {template.category} · {template.aspectRatio}
              </span>
            </div>
            <h2
              id="template-preview-title"
              className="text-base sm:text-lg font-bold text-white truncate mt-0.5"
            >
              {template.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template preview"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Form wrapper with scrollable middle + sticky footer */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Simulated Frame Stage */}
              <div className="lg:col-span-5 flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#070A12] p-4">
                <div
                  data-testid="template-preview-frame"
                  style={getAspectBoxStyle(template.aspectRatio)}
                  className="relative mx-auto rounded-lg overflow-hidden border border-white/15 bg-[#0A0F1C] shadow-inner flex items-center justify-center"
                >
                  <img
                    src={frameImageSrc}
                    alt={`${template.name} dummy frame`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover transition-all duration-200"
                  />

                  {/* LUT Tint Overlay */}
                  <div
                    aria-hidden="true"
                    className={`absolute inset-0 ${getLutOverlayClass(
                      mainVideoClip?.colorGrade.lutId ?? 'none'
                    )}`}
                  />

                  {/* Cinema Bars VFX when configured */}
                  {(mainVideoClip?.vfx.cinemaBars ?? 0) > 0 && (
                    <>
                      <div aria-hidden="true" className="absolute top-0 inset-x-0 h-[10%] bg-black/90" />
                      <div aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[10%] bg-black/90" />
                    </>
                  )}

                  {/* Overlay B-Roll / PiP Cutaways */}
                  {overlayVisualClips.map((ov) => (
                    <div
                      key={ov.id}
                      style={{
                        left: `${50 + (ov.transform?.x ?? 0.22) * 85}%`,
                        top: `${50 + (ov.transform?.y ?? -0.18) * 85}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-[42%] aspect-video rounded border border-purple-300/75 bg-slate-900/90 shadow-lg overflow-hidden flex flex-col items-center justify-center px-1 py-1 text-center"
                    >
                      <Layers className="w-3 h-3 text-purple-300 mb-0.5 shrink-0" aria-hidden="true" />
                      <span className="text-[8px] font-semibold text-purple-100 leading-tight line-clamp-2">
                        {ov.name.replace('Dummy ', '')}
                      </span>
                    </div>
                  ))}

                  {/* Sticker / Emoji overlays */}
                  {emojiClips.map((em) => (
                    <div
                      key={em.id}
                      style={{
                        left: `${50 + (em.transform?.x ?? 0.25) * 90}%`,
                        top: `${50 + (em.transform?.y ?? -0.18) * 90}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 text-2xl drop-shadow-md select-none"
                      title={em.name}
                    >
                      {em.emojiConfig?.emoji}
                    </div>
                  ))}

                  {/* Title / Caption overlays */}
                  {textClips.map((tc) => {
                    const yPct = 50 + (tc.transform?.y ?? 0) * 85;
                    return (
                      <div
                        key={tc.id}
                        style={{ top: `${Math.min(82, Math.max(20, yPct))}%` }}
                        className="absolute inset-x-2 -translate-y-1/2 rounded-md border border-white/15 bg-black/70 px-2 py-1.5 text-center shadow-md"
                      >
                        <p
                          className="text-[11px] font-extrabold tracking-tight leading-snug line-clamp-2"
                          style={{ color: tc.textConfig?.color ?? '#FFFFFF' }}
                        >
                          {tc.textConfig?.text}
                        </p>
                        {tc.textConfig?.subtitle && (
                          <p className="text-[9px] text-slate-200/90 leading-tight line-clamp-1 mt-0.5">
                            {tc.textConfig.subtitle}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {/* Active RORN STUDIO / Custom Watermark Preview Overlay */}
                  {showWatermark && (
                    <div
                      data-testid="template-preview-watermark"
                      style={{ opacity: watermarkSettings.opacity / 100 }}
                      className={`absolute z-10 pointer-events-none ${
                        watermarkSettings.corner === 'top-left'
                          ? 'top-2 left-2'
                          : watermarkSettings.corner === 'bottom-left'
                          ? 'bottom-2 left-2'
                          : watermarkSettings.corner === 'bottom-right'
                          ? 'bottom-2 right-2'
                          : 'top-2 right-2'
                      }`}
                    >
                      {watermarkSettings.customImageDataUrl ? (
                        <img
                          src={watermarkSettings.customImageDataUrl}
                          alt="Custom watermark"
                          className="h-7 max-w-[96px] object-contain rounded shadow-md"
                        />
                      ) : (
                        <div className="flex items-center gap-1 rounded border border-cyan-400/70 bg-[#090E1A]/88 px-2 py-0.5 shadow-lg">
                          <span className="w-3.5 h-3.5 rounded-sm bg-slate-900 border border-amber-400/80 flex items-center justify-center text-[8px] font-extrabold text-white">
                            R
                          </span>
                          <span className="text-[9.5px] font-extrabold tracking-wide text-white">
                            RORN <span className="text-sky-400 font-bold">STUDIO</span>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Clip & Aspect Info below frame so all 4 watermark corners stay clear */}
                <div className="w-full flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-slate-400">
                  <span className="truncate">
                    {mainVideoClip?.name.replace(/^Dummy\s+(?:A-Cam:\s+|Hero:\s+)?/i, '') ?? 'Canvas Frame'}
                  </span>
                  <span className="shrink-0 text-cyan-300">{template.aspectRatio}</span>
                </div>

                {/* Scrubber & Marker Jump Controls */}
                <div className="w-full space-y-2.5 pt-1">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      data-testid="template-preview-play-btn"
                      onClick={() => setIsPlaying((p) => !p)}
                      aria-label={isPlaying ? 'Pause template preview' : 'Play template preview'}
                      className="h-8 w-8 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                    </button>
                    <input
                      type="range"
                      data-testid="template-preview-scrubber"
                      aria-label="Template preview scrubber"
                      min={0}
                      max={durationSec}
                      step={0.1}
                      value={previewTime}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setPreviewTime(Number(e.target.value));
                      }}
                      className="flex-1 accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-[11px] font-mono-tabular text-slate-300 shrink-0 w-24 text-right">
                      {previewTime.toFixed(1)}s / {durationSec.toFixed(1)}s
                    </span>
                  </div>

                  {/* Clickable Markers */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {markers.map((mk) => {
                      const isNear = Math.abs(previewTime - mk.time) < 0.6;
                      return (
                        <button
                          key={mk.id}
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setPreviewTime(mk.time);
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-mono-tabular flex items-center gap-1 border transition-colors ${
                            isNear
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                              : 'border-white/10 bg-[#0D1322] text-slate-300 hover:text-white hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: mk.color }}
                          />
                          <span>{mk.label}</span>
                          <span className="text-slate-400">{mk.time.toFixed(1)}s</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Metadata, Name Input & Dummy Multi-Track Schematic */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                <div className="rounded-xl border border-white/10 bg-[#0D1322] p-4 space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">{template.summary}</p>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono-tabular">
                    <div className="rounded-lg bg-[#080D18] border border-white/5 px-2.5 py-2">
                      <div className="text-sm font-bold text-white">{tracks.length}</div>
                      <div className="text-[10px] text-slate-400">Tracks</div>
                    </div>
                    <div className="rounded-lg bg-[#080D18] border border-white/5 px-2.5 py-2">
                      <div className="text-sm font-bold text-cyan-300">{clips.length}</div>
                      <div className="text-[10px] text-slate-400">Dummy Clips</div>
                    </div>
                    <div className="rounded-lg bg-[#080D18] border border-white/5 px-2.5 py-2">
                      <div className="text-sm font-bold text-amber-300">{markers.length}</div>
                      <div className="text-[10px] text-slate-400">Markers</div>
                    </div>
                  </div>
                </div>

                {/* Project Name Input */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="template-preview-title-input"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Project Name
                  </label>
                  <input
                    id="template-preview-title-input"
                    data-testid="template-preview-title-input"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={preview.suggestedTitle}
                    className="w-full min-h-[40px] rounded-lg border border-white/15 bg-[#070A12] px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {/* Multi-Track Dummy Video Layout Schematic */}
                <div
                  data-testid="template-preview-timeline-schematic"
                  className="rounded-xl border border-white/10 bg-[#070A12] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                      Multi-Track Layout Blueprint
                    </span>
                    <span className="font-mono-tabular text-slate-400 flex items-center gap-1">
                      <Bookmark className="w-3 h-3 text-amber-300" aria-hidden="true" />
                      {markers.length} cues · {durationSec.toFixed(1)}s
                    </span>
                  </div>

                  <div className="relative space-y-1.5 pt-1">
                    {tracks.map((track) => {
                      const trackClips: TimelineClip[] = clips.filter((c) => c.trackId === track.id);
                      return (
                        <div key={track.id} className="flex items-center gap-2">
                          <span className="w-24 sm:w-28 shrink-0 text-[10px] font-mono-tabular text-slate-400 truncate">
                            {track.label}
                          </span>
                          <div className="relative flex-1 h-6 rounded bg-[#0D1322] border border-white/5 overflow-hidden">
                            {trackClips.map((clip) => {
                              const leftPct = Math.min(100, (clip.startTime / Math.max(0.1, durationSec)) * 100);
                              const widthPct = Math.max(
                                3,
                                Math.min(100 - leftPct, (clip.duration / Math.max(0.1, durationSec)) * 100)
                              );
                              return (
                                <button
                                  key={clip.id}
                                  type="button"
                                  aria-label={clip.name}
                                  title={`${clip.name} (${clip.startTime.toFixed(1)}s - ${(clip.startTime + clip.duration).toFixed(1)}s)`}
                                  onClick={() => {
                                    setIsPlaying(false);
                                    setPreviewTime(clip.startTime + Math.min(0.3, clip.duration / 2));
                                  }}
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                  className={`absolute top-0.5 bottom-0.5 rounded border px-1.5 text-[9px] font-medium truncate text-left transition-opacity hover:opacity-100 opacity-90 ${getTrackBarClass(
                                    track
                                  )}`}
                                >
                                  {widthPct >= 9 ? clip.name.replace('Dummy ', '') : ''}
                                </button>
                              );
                            })}
                            {/* Scrubber Needle */}
                            <div
                              aria-hidden="true"
                              style={{ left: `${playheadPct}%` }}
                              className="absolute top-0 bottom-0 w-0.5 bg-cyan-300 pointer-events-none"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Footer Actions (Always visible on mobile & desktop) */}
          <footer className="shrink-0 px-4 sm:px-6 py-3 border-t border-white/10 bg-[#0E1526] flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              data-testid="template-preview-cancel-btn"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="template-preview-apply-btn"
              className="min-h-[40px] px-5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-xs font-bold text-slate-950 flex items-center gap-1.5 transition-colors shadow-lg shadow-cyan-500/20"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Apply &amp; Create Project</span>
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
