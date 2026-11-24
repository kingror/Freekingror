import type { AspectRatio, ExportFormat, ExportResolution, VideoCodec } from '../types/editor';

export interface SocialExportPreset {
  id: string;
  label: string;
  platform: string;
  aspectRatio: AspectRatio;
  format: ExportFormat;
  codec?: VideoCodec;
  resolution: ExportResolution;
  fps: 24 | 30 | 60;
  bitrateMbps: number;
  codecBadge: string;
}

export const SOCIAL_EXPORT_PRESETS: SocialExportPreset[] = [
  {
    id: 'tiktok',
    label: 'TikTok / Reels',
    platform: 'TikTok',
    aspectRatio: '9:16',
    format: 'mp4',
    resolution: '1080p',
    fps: 60,
    bitrateMbps: 20,
    codecBadge: '9:16 · MP4 · 60fps',
  },
  {
    id: 'mobile_hevc',
    label: 'Mobile HEVC',
    platform: 'Mobile',
    aspectRatio: '9:16',
    format: 'mp4',
    codec: 'hevc',
    resolution: '1080p',
    fps: 60,
    bitrateMbps: 10,
    codecBadge: '9:16 · MP4 · H.265',
  },
  {
    id: 'youtube',
    label: 'YouTube 4K',
    platform: 'YouTube',
    aspectRatio: '16:9',
    format: 'mp4',
    resolution: '2160p',
    fps: 60,
    bitrateMbps: 36,
    codecBadge: '16:9 · MP4 · 4K60',
  },
  {
    id: 'instagram_square',
    label: 'Instagram 1:1',
    platform: 'Instagram',
    aspectRatio: '1:1',
    format: 'mp4',
    resolution: '1080p',
    fps: 30,
    bitrateMbps: 14,
    codecBadge: '1:1 · MP4 · 1080p',
  },
  {
    id: 'instagram_portrait',
    label: 'IG Feed 4:5',
    platform: 'Instagram',
    aspectRatio: '4:5',
    format: 'mp4',
    resolution: '1080p',
    fps: 30,
    bitrateMbps: 14,
    codecBadge: '4:5 · MP4 · 1080p',
  },
  {
    id: 'youtube_shorts_webm',
    label: 'YT Shorts VP9',
    platform: 'YouTube',
    aspectRatio: '9:16',
    format: 'webm',
    codec: 'vp9',
    resolution: '1080p',
    fps: 60,
    bitrateMbps: 18,
    codecBadge: '9:16 · WEBM · VP9',
  },
  {
    id: 'cinema_scope',
    label: 'Cinema 21:9',
    platform: 'Cinema',
    aspectRatio: '21:9',
    format: 'mov',
    resolution: '2160p',
    fps: 24,
    bitrateMbps: 40,
    codecBadge: '21:9 · MOV · 24fps',
  },
];

export function findMatchingSocialPresetId(
  aspectRatio: AspectRatio,
  settings: {
    format: ExportFormat;
    codec?: VideoCodec;
    resolution: ExportResolution;
    fps: 24 | 30 | 60;
  }
): string | null {
  const activeCodec = settings.codec ?? 'auto';
  const exact = SOCIAL_EXPORT_PRESETS.find((p) => {
    const presetCodec = p.codec ?? 'auto';
    const codecMatches =
      activeCodec === 'auto'
        ? presetCodec === 'auto' || (p.format === 'webm' && presetCodec === 'vp9')
        : presetCodec === activeCodec ||
          (activeCodec === 'h264' &&
            presetCodec === 'auto' &&
            (p.format === 'mp4' || p.format === 'mov'));
    return (
      p.aspectRatio === aspectRatio &&
      p.format === settings.format &&
      p.resolution === settings.resolution &&
      p.fps === settings.fps &&
      codecMatches
    );
  });
  return exact ? exact.id : null;
}
