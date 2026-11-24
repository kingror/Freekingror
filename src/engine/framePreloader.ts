import type { MediaAsset, TimelineClip, TimelineTrack } from '../types/editor';
import { clamp } from './timelineMath';
import { resolveRenderableAssetSrc } from './proxyGenerator';

export interface PreloadFrameTarget {
  clipId: string;
  assetId: string;
  src: string;
  mediaKind: 'video' | 'image';
  targetSourceTime: number;
  priority: 0 | 1;
}

/**
 * Plans ahead-of-time decode targets across all visible visual tracks so upcoming
 * multi-track clips (overlays, PiP, transitions, cut seams) begin buffering and
 * seeking to their entry frame before the playhead reaches them.
 */
export function planAheadOfTimeDecodeTargets(params: {
  playhead: number;
  lookaheadSec?: number;
  playbackRate?: number;
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  assets: MediaAsset[];
  preferProxy?: boolean;
}): PreloadFrameTarget[] {
  const {
    playhead,
    lookaheadSec = 1.75,
    playbackRate = 1,
    clips,
    tracks,
    assets,
    preferProxy = true,
  } = params;

  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const hasSoloVisual = tracks.some((t) => t.type !== 'audio' && t.solo);
  const effectiveLookahead = clamp(lookaheadSec * Math.max(1, playbackRate), 0.75, 4);

  const candidates: Array<PreloadFrameTarget & { clipStart: number }> = [];

  for (const clip of clips) {
    if (clip.kind !== 'video' && clip.kind !== 'image') continue;
    const track = trackMap.get(clip.trackId);
    if (!track || track.hidden || track.type === 'audio') continue;
    if (hasSoloVisual && !track.solo) continue;

    const clipEnd = clip.startTime + clip.duration;
    const isActive = playhead >= clip.startTime && playhead <= clipEnd;
    const isImminent =
      !isActive && clip.startTime > playhead && clip.startTime <= playhead + effectiveLookahead;
    if (!isActive && !isImminent) continue;

    const asset = assetMap.get(clip.assetId);
    if (!asset || !asset.src) continue;
    if (asset.kind !== 'video' && asset.kind !== 'image') continue;

    const renderSrc = resolveRenderableAssetSrc(asset, preferProxy);
    if (!renderSrc) continue;

    const localTime = isActive ? Math.max(0, playhead - clip.startTime) : 0;
    const targetSourceTime = clamp(
      clip.sourceOffset + localTime * clamp(clip.speed || 1, 0.25, 4),
      0,
      Math.max(0, (asset.duration || clip.duration) - 0.04)
    );

    candidates.push({
      clipId: clip.id,
      assetId: asset.id,
      src: renderSrc,
      mediaKind: asset.kind,
      targetSourceTime,
      priority: isActive ? 0 : 1,
      clipStart: clip.startTime,
    });
  }

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.clipStart - b.clipStart;
  });

  const deduped = new Map<string, PreloadFrameTarget>();
  for (const item of candidates) {
    const existing = deduped.get(item.src);
    if (!existing || item.priority < existing.priority) {
      deduped.set(item.src, {
        clipId: item.clipId,
        assetId: item.assetId,
        src: item.src,
        mediaKind: item.mediaKind,
        targetSourceTime: item.targetSourceTime,
        priority: item.priority,
      });
    }
  }

  return Array.from(deduped.values());
}
