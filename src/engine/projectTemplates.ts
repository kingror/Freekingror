import type {
  AspectRatio,
  ClipGroup,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
} from '../types/editor';
import { computeProjectProgress, type SavedProjectRecord } from './projectStorage';
import { SAMPLE_IMAGES } from './sampleProject';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  DEFAULT_VFX,
  getProjectDuration,
} from './timelineMath';

export type TemplateCategory = 'All' | 'Social' | 'Vlog' | 'Business' | 'Cinema';

export interface VideoProjectTemplate {
  id: string;
  name: string;
  category: Exclude<TemplateCategory, 'All'>;
  aspectRatio: AspectRatio;
  targetDurationSec: number;
  summary: string;
  structureHint: string;
  thumbnailSrc: string;
  accentLabel: string;
  buildBlueprint: (uid: string) => {
    tracks: TimelineTrack[];
    clips: TimelineClip[];
    groups: ClipGroup[];
    markers: TimelineMarker[];
    initialPlayhead: number;
  };
}

function makeClipBase(overrides: Partial<TimelineClip> & Pick<TimelineClip, 'id' | 'assetId' | 'trackId' | 'name' | 'kind' | 'startTime' | 'duration'>): TimelineClip {
  return {
    sourceOffset: 0,
    speed: 1,
    speedRamp: 'none',
    reversed: false,
    freezeFrame: false,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    audioKeyframes: [],
    colorGrade: { ...DEFAULT_COLOR_GRADE },
    vfx: { ...DEFAULT_VFX },
    chromaKey: { ...DEFAULT_CHROMA_KEY },
    transitionIn: { type: 'none', duration: 0.3 },
    audio: { ...DEFAULT_AUDIO_CONFIG },
    ...overrides,
  };
}

export const VIDEO_PROJECT_TEMPLATES: VideoProjectTemplate[] = [
  {
    id: 'tiktok_vlog',
    name: 'TikTok Vlog',
    category: 'Social',
    aspectRatio: '9:16',
    targetDurationSec: 14,
    summary: 'Fast vertical vlog opener with hook captions, B-roll cutaway, reaction sticker, and rhythmic beat markers.',
    structureHint: 'Captions · B-Roll · A-Cam · Beat · Pop SFX',
    thumbnailSrc: SAMPLE_IMAGES.city,
    accentLabel: '9:16 Vertical',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV2 = `track_v2_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;
      const tA2 = `track_a2_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Captions', muted: false, locked: false, hidden: false },
        { id: tV2, type: 'overlay', role: 'overlay', label: 'V2 B-Roll Cutaway', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 A-Cam Vlog', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'music', label: 'A1 Trending Beat', muted: false, locked: false, hidden: false },
        { id: tA2, type: 'audio', role: 'sfx', label: 'A2 Pop SFX', muted: false, locked: false, hidden: false },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_tv_v1_hook_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy A-Cam: Hook Scene',
          kind: 'image',
          startTime: 0,
          duration: 3.5,
          keyframes: [
            { id: `kf_${uid}_1`, time: 0, easing: 'easeOut', x: 0, y: 0, scale: 1.04, rotation: 0, opacity: 1 },
            { id: `kf_${uid}_2`, time: 3.5, easing: 'easeInOut', x: 0, y: -0.02, scale: 1.15, rotation: 0, opacity: 1 },
          ],
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'tealOrange', contrast: 10 },
          transitionIn: { type: 'zoomIn', duration: 0.35 },
        }),
        makeClipBase({
          id: `clip_tv_v1_story_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy A-Cam: Day Story',
          kind: 'image',
          startTime: 3.5,
          duration: 5.5,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'goldenHour', contrast: 6 },
          transitionIn: { type: 'whipPan', duration: 0.45 },
        }),
        makeClipBase({
          id: `clip_tv_v1_outro_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy A-Cam: Loop Outro',
          kind: 'image',
          startTime: 9.0,
          duration: 5.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'cyberNeon', contrast: 12 },
          transitionIn: { type: 'pushLeft', duration: 0.4 },
        }),
        makeClipBase({
          id: `clip_tv_v2_broll_${uid}`,
          assetId: 'asset_chroma_rig',
          trackId: tV2,
          name: 'Dummy B-Roll Overlay',
          kind: 'image',
          startTime: 4.0,
          duration: 4.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0.22, y: -0.22, scale: 0.46 },
          chromaKey: { enabled: true, color: '#19d819', similarity: 54, smoothness: 20, spill: 45 },
        }),
        makeClipBase({
          id: `clip_tv_v2_emoji_${uid}`,
          assetId: 'emoji_builtin',
          trackId: tV2,
          name: 'Reaction Sticker',
          kind: 'emoji',
          startTime: 8.2,
          duration: 2.2,
          transform: { ...DEFAULT_TRANSFORM, x: 0.26, y: -0.18, scale: 1 },
          emojiConfig: {
            emoji: '🔥',
            label: 'Viral Reaction',
            style: 'sticker',
            animation: 'bounce',
            size: 112,
            glowColor: '#f59e0b',
            bgColor: '#0F172A',
          },
        }),
        makeClipBase({
          id: `clip_tv_t1_hook_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Hook Title Card',
          kind: 'text',
          startTime: 0.1,
          duration: 3.1,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: -0.27, scale: 1 },
          textConfig: {
            text: 'DAY IN MY STUDIO',
            subtitle: '3 edits that doubled retention',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 52,
            color: '#FFFFFF',
            bgColor: '#090A0D',
            bgOpacity: 0.6,
            strokeColor: '#000000',
            animation: 'pop',
            preset: 'kinetic',
          },
        }),
        makeClipBase({
          id: `clip_tv_t1_cta_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Loop CTA Caption',
          kind: 'text',
          startTime: 10.6,
          duration: 3.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0.24, scale: 1 },
          textConfig: {
            text: 'FOLLOW FOR PART 2',
            subtitle: 'Save template for your next reel',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 42,
            color: '#FDE68A',
            bgColor: '#090A0D',
            bgOpacity: 0.55,
            strokeColor: '#000000',
            animation: 'slideUp',
            preset: 'lowerThird',
          },
        }),
        makeClipBase({
          id: `clip_tv_a1_beat_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Trending Beat Bed',
          kind: 'audio',
          startTime: 0,
          duration: 14.0,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 82, fadeIn: 0.3, fadeOut: 0.9 },
        }),
        makeClipBase({
          id: `clip_tv_a2_pop_${uid}`,
          assetId: 'asset_sfx_shutter',
          trackId: tA2,
          name: 'Cut Snap SFX',
          kind: 'audio',
          startTime: 3.3,
          duration: 0.45,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 95 },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_tv_1_${uid}`, time: 0, label: 'Hook (0-2s)', color: '#22d3ee' },
        { id: `mk_tv_2_${uid}`, time: 3.5, label: 'Story Setup', color: '#f59e0b' },
        { id: `mk_tv_3_${uid}`, time: 9.0, label: 'Climax Cut', color: '#a855f7' },
        { id: `mk_tv_4_${uid}`, time: 12.5, label: 'CTA Loop', color: '#10b981' },
      ];

      return { tracks, clips, groups: [], markers, initialPlayhead: 0.5 };
    },
  },
  {
    id: 'youtube_short',
    name: 'YouTube Short',
    category: 'Social',
    aspectRatio: '9:16',
    targetDurationSec: 12,
    summary: 'High-retention 9:16 template built around a 1-second hook, jump-cut pacing, PiP reaction, and sub-bass drop.',
    structureHint: 'Subtitles · PiP Cam · Jump Cuts · Groove · Impact',
    thumbnailSrc: SAMPLE_IMAGES.mountain,
    accentLabel: '9:16 Shorts',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV2 = `track_v2_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;
      const tA2 = `track_a2_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Hook & Subtitles', muted: false, locked: false, hidden: false },
        { id: tV2, type: 'overlay', role: 'overlay', label: 'V2 PiP Reaction', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 Main Cut', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'music', label: 'A1 Bass Groove', muted: false, locked: false, hidden: false },
        { id: tA2, type: 'audio', role: 'sfx', label: 'A2 Punch SFX', muted: false, locked: false, hidden: false },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_ys_v1_1_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Shot 01 (Hook)',
          kind: 'image',
          startTime: 0,
          duration: 2.5,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'goldenHour', contrast: 10 },
          transitionIn: { type: 'shutterFlash', duration: 0.25 },
        }),
        makeClipBase({
          id: `clip_ys_v1_2_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy Shot 02 (Reveal)',
          kind: 'image',
          startTime: 2.5,
          duration: 4.5,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'tealOrange', contrast: 12 },
          transitionIn: { type: 'glitchCut', duration: 0.35 },
        }),
        makeClipBase({
          id: `clip_ys_v1_3_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Shot 03 (Payoff)',
          kind: 'image',
          startTime: 7.0,
          duration: 5.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'vividPop', contrast: 8 },
          transitionIn: { type: 'zoomOut', duration: 0.4 },
        }),
        makeClipBase({
          id: `clip_ys_v2_pip_${uid}`,
          assetId: 'asset_chroma_rig',
          trackId: tV2,
          name: 'Dummy PiP Commentary',
          kind: 'image',
          startTime: 2.8,
          duration: 6.2,
          transform: { ...DEFAULT_TRANSFORM, x: -0.24, y: 0.2, scale: 0.44 },
          chromaKey: { enabled: true, color: '#19d819', similarity: 54, smoothness: 20, spill: 45 },
        }),
        makeClipBase({
          id: `clip_ys_t1_hook_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: '1-Sec Hook Banner',
          kind: 'text',
          startTime: 0,
          duration: 2.3,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: -0.22, scale: 1 },
          textConfig: {
            text: 'WAIT FOR THE DROP',
            subtitle: 'Shot & graded in 60fps',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 50,
            color: '#FBBF24',
            bgColor: '#090A0D',
            bgOpacity: 0.65,
            strokeColor: '#000000',
            animation: 'bounce',
            preset: 'kinetic',
          },
        }),
        makeClipBase({
          id: `clip_ys_t1_sub_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Subscribe End Tag',
          kind: 'text',
          startTime: 9.2,
          duration: 2.6,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0.25, scale: 1 },
          textConfig: {
            text: 'SUBSCRIBE FOR MORE',
            subtitle: 'New breakdowns every week',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 40,
            color: '#FFFFFF',
            bgColor: '#DC2626',
            bgOpacity: 0.85,
            strokeColor: '#000000',
            animation: 'pop',
            preset: 'lowerThird',
          },
        }),
        makeClipBase({
          id: `clip_ys_a1_groove_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Bass Groove Bed',
          kind: 'audio',
          startTime: 0,
          duration: 12.0,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 85, fadeIn: 0.2, fadeOut: 0.8 },
        }),
        makeClipBase({
          id: `clip_ys_a2_sub_${uid}`,
          assetId: 'asset_sfx_subdrop',
          trackId: tA2,
          name: 'Drop Impact SFX',
          kind: 'audio',
          startTime: 2.3,
          duration: 1.6,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 96 },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_ys_1_${uid}`, time: 0, label: '1-Sec Hook', color: '#22d3ee' },
        { id: `mk_ys_2_${uid}`, time: 2.5, label: 'Value Reveal', color: '#f59e0b' },
        { id: `mk_ys_3_${uid}`, time: 7.0, label: 'Visual Payoff', color: '#a855f7' },
        { id: `mk_ys_4_${uid}`, time: 10.5, label: 'Subscribe End', color: '#ef4444' },
      ];

      return { tracks, clips, groups: [], markers, initialPlayhead: 0.4 };
    },
  },
  {
    id: 'corporate_promo',
    name: 'Corporate Promo',
    category: 'Business',
    aspectRatio: '16:9',
    targetDurationSec: 18,
    summary: 'Widescreen 16:9 brand commercial blueprint with clean Ken Burns motion, headline lower-thirds, and closing lockup.',
    structureHint: 'Headlines · Showcase · Hero 16:9 · Bed · Chimes',
    thumbnailSrc: SAMPLE_IMAGES.mountain,
    accentLabel: '16:9 Widescreen',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV2 = `track_v2_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;
      const tA2 = `track_a2_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Brand Headlines', muted: false, locked: false, hidden: false },
        { id: tV2, type: 'overlay', role: 'overlay', label: 'V2 Product Showcase', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 Hero Footage', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'music', label: 'A1 Corporate Bed', muted: false, locked: false, hidden: false },
        { id: tA2, type: 'audio', role: 'sfx', label: 'A2 Transition Chimes', muted: false, locked: false, hidden: false },
      ];

      const prodClipId = `clip_cp_v2_prod_${uid}`;
      const headlineClipId = `clip_cp_t1_h1_${uid}`;
      const groupId = `grp_corp_brand_${uid}`;
      const groups: ClipGroup[] = [
        {
          id: groupId,
          name: 'Brand Lower-Third Package',
          clipIds: [prodClipId, headlineClipId],
          transform: { ...DEFAULT_TRANSFORM },
          color: '#38bdf8',
          keyframes: [
            { id: `gkf_${uid}_1`, time: 0.4, easing: 'easeOut', x: -0.05, y: 0, scale: 0.96, rotation: 0, opacity: 0.2 },
            { id: `gkf_${uid}_2`, time: 1.2, easing: 'easeOut', x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
          ],
        },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_cp_v1_open_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Hero: Vision Opener',
          kind: 'image',
          startTime: 0,
          duration: 6.0,
          keyframes: [
            { id: `kf_cp_${uid}_1`, time: 0, easing: 'easeOut', x: 0, y: 0, scale: 1.0, rotation: 0, opacity: 1 },
            { id: `kf_cp_${uid}_2`, time: 6.0, easing: 'linear', x: -0.02, y: -0.01, scale: 1.1, rotation: 0, opacity: 1 },
          ],
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'cleanPro', contrast: 6, vignette: 16 },
          transitionIn: { type: 'dipBlack', duration: 0.7 },
        }),
        makeClipBase({
          id: `clip_cp_v1_mid_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy Hero: Global Scale',
          kind: 'image',
          startTime: 6.0,
          duration: 6.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'silverNoir', contrast: 10, vignette: 20 },
          transitionIn: { type: 'crossDissolve', duration: 0.8 },
        }),
        makeClipBase({
          id: `clip_cp_v1_end_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Hero: Closing Lockup',
          kind: 'image',
          startTime: 12.0,
          duration: 6.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'goldenHour', contrast: 8, vignette: 22 },
          transitionIn: { type: 'crossDissolve', duration: 0.8 },
        }),
        makeClipBase({
          id: prodClipId,
          assetId: 'asset_chroma_rig',
          trackId: tV2,
          name: 'Dummy Product Cutaway',
          kind: 'image',
          startTime: 8.5,
          duration: 5.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0.28, y: 0.12, scale: 0.5 },
          chromaKey: { enabled: true, color: '#19d819', similarity: 54, smoothness: 20, spill: 45 },
        }),
        makeClipBase({
          id: headlineClipId,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Headline: Built for Teams',
          kind: 'text',
          startTime: 0.6,
          duration: 4.5,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0.25, scale: 1 },
          textConfig: {
            text: 'NEXT-GEN WORKFLOW',
            subtitle: 'Faster delivery across global creative teams',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 48,
            color: '#F8FAFC',
            bgColor: '#090D16',
            bgOpacity: 0.65,
            strokeColor: '#000000',
            animation: 'slideUp',
            preset: 'lowerThird',
          },
        }),
        makeClipBase({
          id: `clip_cp_t1_h2_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Closing Logo Slate',
          kind: 'text',
          startTime: 13.0,
          duration: 4.5,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0, scale: 1 },
          textConfig: {
            text: 'YOUR BRAND HERE',
            subtitle: 'www.yourcompany.com · Book a Demo',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 54,
            color: '#FFFFFF',
            bgColor: '#090A0D',
            bgOpacity: 0.5,
            strokeColor: '#000000',
            animation: 'fade',
            preset: 'title',
          },
        }),
        makeClipBase({
          id: `clip_cp_a1_bed_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Corporate Music Bed',
          kind: 'audio',
          startTime: 0,
          duration: 18.0,
          audioKeyframes: [
            { id: `akf_cp_${uid}_1`, time: 0, easing: 'easeOut', volume: 78, pan: 0 },
            { id: `akf_cp_${uid}_2`, time: 9.0, easing: 'easeInOut', volume: 65, pan: 0 },
            { id: `akf_cp_${uid}_3`, time: 18.0, easing: 'easeIn', volume: 82, pan: 0 },
          ],
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 78, fadeIn: 1.0, fadeOut: 1.4 },
        }),
        makeClipBase({
          id: `clip_cp_a2_whoosh_${uid}`,
          assetId: 'asset_sfx_whoosh',
          trackId: tA2,
          name: 'Slide Transition Whoosh',
          kind: 'audio',
          startTime: 5.5,
          duration: 1.6,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 72 },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_cp_1_${uid}`, time: 0, label: 'Brand Opener', color: '#22d3ee' },
        { id: `mk_cp_2_${uid}`, time: 4.5, label: 'Problem & Vision', color: '#38bdf8' },
        { id: `mk_cp_3_${uid}`, time: 9.5, label: 'Solution Demo', color: '#f59e0b' },
        { id: `mk_cp_4_${uid}`, time: 15.0, label: 'Closing Logo', color: '#10b981' },
      ];

      return { tracks, clips, groups, markers, initialPlayhead: 1.0 };
    },
  },
  {
    id: 'podcast_highlight',
    name: 'Podcast Highlight',
    category: 'Vlog',
    aspectRatio: '1:1',
    targetDurationSec: 15,
    summary: 'Square 1:1 clip layout with split speaker framing, quote captions, voiceover clarity preset, and chapter markers.',
    structureHint: 'Quote Captions · Guest Split · Host Cam · Theme',
    thumbnailSrc: SAMPLE_IMAGES.city,
    accentLabel: '1:1 Square',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV2 = `track_v2_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Quote Captions', muted: false, locked: false, hidden: false },
        { id: tV2, type: 'overlay', role: 'overlay', label: 'V2 Guest Split', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 Host Cam', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'voiceover', label: 'A1 Podcast Mix', muted: false, locked: false, hidden: false },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_ph_v1_host_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy Host Camera',
          kind: 'image',
          startTime: 0,
          duration: 15.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'cleanPro', contrast: 8 },
        }),
        makeClipBase({
          id: `clip_ph_v2_guest_${uid}`,
          assetId: 'asset_chroma_rig',
          trackId: tV2,
          name: 'Dummy Guest Picture-in-Picture',
          kind: 'image',
          startTime: 3.0,
          duration: 9.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0.25, y: -0.18, scale: 0.45 },
          chromaKey: { enabled: true, color: '#19d819', similarity: 54, smoothness: 20, spill: 45 },
        }),
        makeClipBase({
          id: `clip_ph_t1_quote_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Speaker Quote Bar',
          kind: 'text',
          startTime: 1.0,
          duration: 12.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0.28, scale: 1 },
          textConfig: {
            text: '“CONSISTENCY BEATS COMPLEXITY”',
            subtitle: 'Episode 42 · Creator Roundtable',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 40,
            color: '#F9FAFB',
            bgColor: '#090A0D',
            bgOpacity: 0.72,
            strokeColor: '#000000',
            animation: 'slideUp',
            preset: 'lowerThird',
          },
        }),
        makeClipBase({
          id: `clip_ph_a1_mix_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Intro Theme & Mic Bed',
          kind: 'audio',
          startTime: 0,
          duration: 15.0,
          audio: {
            ...DEFAULT_AUDIO_CONFIG,
            volume: 86,
            fadeIn: 0.6,
            fadeOut: 1.0,
            voiceIsolation: true,
            highPassHz: 90,
          },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_ph_1_${uid}`, time: 0, label: 'Cold Open', color: '#22d3ee' },
        { id: `mk_ph_2_${uid}`, time: 4.0, label: 'Key Takeaway', color: '#f59e0b' },
        { id: `mk_ph_3_${uid}`, time: 11.0, label: 'Outro Bump', color: '#10b981' },
      ];

      return { tracks, clips, groups: [], markers, initialPlayhead: 1.5 };
    },
  },
  {
    id: 'product_launch',
    name: 'Product Launch 4:5',
    category: 'Business',
    aspectRatio: '4:5',
    targetDurationSec: 12,
    summary: 'Portrait feed 4:5 promo template with rapid shutter SFX cuts, spec callout overlays, and launch CTA markers.',
    structureHint: 'Callouts · Spec Layer · Hero 4:5 · Pulse · Shutter',
    thumbnailSrc: SAMPLE_IMAGES.city,
    accentLabel: '4:5 Feed Promo',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV2 = `track_v2_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;
      const tA2 = `track_a2_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Feature Callouts', muted: false, locked: false, hidden: false },
        { id: tV2, type: 'overlay', role: 'overlay', label: 'V2 Spec Overlay', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 Hero Shot', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'music', label: 'A1 Launch Pulse', muted: false, locked: false, hidden: false },
        { id: tA2, type: 'audio', role: 'sfx', label: 'A2 Shutter Hits', muted: false, locked: false, hidden: false },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_pl_v1_1_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy Teaser Angle',
          kind: 'image',
          startTime: 0,
          duration: 4.5,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'silverNoir', contrast: 14 },
        }),
        makeClipBase({
          id: `clip_pl_v1_2_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Hero Reveal',
          kind: 'image',
          startTime: 4.5,
          duration: 7.5,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'goldenHour', contrast: 10 },
          transitionIn: { type: 'wipeLeft', duration: 0.45 },
        }),
        makeClipBase({
          id: `clip_pl_v2_spec_${uid}`,
          assetId: 'asset_chroma_rig',
          trackId: tV2,
          name: 'Dummy Spec Close-Up',
          kind: 'image',
          startTime: 5.0,
          duration: 5.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0.2, y: 0.14, scale: 0.5 },
          chromaKey: { enabled: true, color: '#19d819', similarity: 54, smoothness: 20, spill: 45 },
        }),
        makeClipBase({
          id: `clip_pl_t1_spec_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Callout: Edition Drop',
          kind: 'text',
          startTime: 1.2,
          duration: 4.0,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: -0.22, scale: 1 },
          textConfig: {
            text: 'STUDIO EDITION',
            subtitle: 'Precision hardware · Ships Friday',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 48,
            color: '#F9FAFB',
            bgColor: '#090A0D',
            bgOpacity: 0.6,
            strokeColor: '#000000',
            animation: 'slideUp',
            preset: 'title',
          },
        }),
        makeClipBase({
          id: `clip_pl_a1_pulse_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Launch Pulse Bed',
          kind: 'audio',
          startTime: 0,
          duration: 12.0,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 84, fadeIn: 0.4, fadeOut: 1.0 },
        }),
        makeClipBase({
          id: `clip_pl_a2_shutter_${uid}`,
          assetId: 'asset_sfx_shutter',
          trackId: tA2,
          name: 'Reveal Shutter Hit',
          kind: 'audio',
          startTime: 4.4,
          duration: 0.45,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 94 },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_pl_1_${uid}`, time: 0, label: 'Teaser Reveal', color: '#22d3ee' },
        { id: `mk_pl_2_${uid}`, time: 4.5, label: 'Hero Angle', color: '#f59e0b' },
        { id: `mk_pl_3_${uid}`, time: 7.5, label: 'Feature Callout', color: '#a855f7' },
        { id: `mk_pl_4_${uid}`, time: 10.5, label: 'Pre-Order CTA', color: '#10b981' },
      ];

      return { tracks, clips, groups: [], markers, initialPlayhead: 0.6 };
    },
  },
  {
    id: 'cinema_trailer',
    name: 'Cinema Trailer 21:9',
    category: 'Cinema',
    aspectRatio: '21:9',
    targetDurationSec: 16,
    summary: 'Anamorphic 21:9 teaser with dramatic letterbox grades, full-screen title cards, and sub-bass impact hits.',
    structureHint: 'Title Cards · FX · Anamorphic · Score · Sub Drops',
    thumbnailSrc: SAMPLE_IMAGES.mountain,
    accentLabel: '21:9 Scope',
    buildBlueprint: (uid) => {
      const tT1 = `track_t1_${uid}`;
      const tV1 = `track_v1_${uid}`;
      const tA1 = `track_a1_${uid}`;
      const tA2 = `track_a2_${uid}`;

      const tracks: TimelineTrack[] = [
        { id: tT1, type: 'text', role: 'titles', label: 'T1 Title Cards', muted: false, locked: false, hidden: false },
        { id: tV1, type: 'video', role: 'main', label: 'V1 Anamorphic Main', muted: false, locked: false, hidden: false },
        { id: tA1, type: 'audio', role: 'music', label: 'A1 Trailer Score', muted: false, locked: false, hidden: false },
        { id: tA2, type: 'audio', role: 'sfx', label: 'A2 Sub Drops', muted: false, locked: false, hidden: false },
      ];

      const clips: TimelineClip[] = [
        makeClipBase({
          id: `clip_ct_v1_act1_${uid}`,
          assetId: 'asset_alpine',
          trackId: tV1,
          name: 'Dummy Anamorphic Act I',
          kind: 'image',
          startTime: 0,
          duration: 8.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'tealOrange', contrast: 12, vignette: 30 },
          vfx: { ...DEFAULT_VFX, cinemaBars: 65, bloom: 14 },
          transitionIn: { type: 'dipBlack', duration: 0.9 },
        }),
        makeClipBase({
          id: `clip_ct_v1_act2_${uid}`,
          assetId: 'asset_city',
          trackId: tV1,
          name: 'Dummy Anamorphic Act II',
          kind: 'image',
          startTime: 8.0,
          duration: 8.0,
          colorGrade: { ...DEFAULT_COLOR_GRADE, lutId: 'silverNoir', contrast: 16, vignette: 35 },
          vfx: { ...DEFAULT_VFX, cinemaBars: 65, bloom: 20 },
          transitionIn: { type: 'crossDissolve', duration: 1.0 },
        }),
        makeClipBase({
          id: `clip_ct_t1_slam_${uid}`,
          assetId: 'text_builtin',
          trackId: tT1,
          name: 'Title Slam Card',
          kind: 'text',
          startTime: 10.2,
          duration: 4.5,
          transform: { ...DEFAULT_TRANSFORM, x: 0, y: 0, scale: 1 },
          textConfig: {
            text: 'BEYOND THE RIDGE',
            subtitle: 'Shot in 21:9 Anamorphic Scope',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 58,
            color: '#FFFFFF',
            bgColor: '#000000',
            bgOpacity: 0.35,
            strokeColor: '#000000',
            animation: 'fade',
            preset: 'title',
          },
        }),
        makeClipBase({
          id: `clip_ct_a1_score_${uid}`,
          assetId: 'asset_score',
          trackId: tA1,
          name: 'Trailer Score Bed',
          kind: 'audio',
          startTime: 0,
          duration: 16.0,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 84, fadeIn: 1.2, fadeOut: 1.6 },
        }),
        makeClipBase({
          id: `clip_ct_a2_sub_${uid}`,
          assetId: 'asset_sfx_subdrop',
          trackId: tA2,
          name: 'Title Slam Sub Drop',
          kind: 'audio',
          startTime: 10.0,
          duration: 1.6,
          audio: { ...DEFAULT_AUDIO_CONFIG, volume: 100 },
        }),
      ];

      const markers: TimelineMarker[] = [
        { id: `mk_ct_1_${uid}`, time: 0, label: 'Cold Fade', color: '#22d3ee' },
        { id: `mk_ct_2_${uid}`, time: 5.0, label: 'Act I Rise', color: '#38bdf8' },
        { id: `mk_ct_3_${uid}`, time: 10.2, label: 'Title Slam', color: '#f59e0b' },
        { id: `mk_ct_4_${uid}`, time: 14.5, label: 'Coming Soon', color: '#a855f7' },
      ];

      return { tracks, clips, groups: [], markers, initialPlayhead: 0.8 };
    },
  },
];

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'All',
  'Social',
  'Vlog',
  'Business',
  'Cinema',
];

export function filterProjectTemplates(
  templates: VideoProjectTemplate[],
  category: TemplateCategory,
  searchQuery: string
): VideoProjectTemplate[] {
  const q = searchQuery.trim().toLowerCase();
  return templates.filter((tpl) => {
    if (category !== 'All' && tpl.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      tpl.name.toLowerCase().includes(q) ||
      tpl.category.toLowerCase().includes(q) ||
      tpl.aspectRatio.toLowerCase().includes(q) ||
      tpl.summary.toLowerCase().includes(q) ||
      tpl.structureHint.toLowerCase().includes(q)
    );
  });
}

export interface TemplatePreviewData {
  template: VideoProjectTemplate;
  suggestedTitle: string;
  durationSec: number;
  initialPlayhead: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  groups: ClipGroup[];
  markers: TimelineMarker[];
}

export function computeTemplateSuggestedTitle(
  template: VideoProjectTemplate,
  existingProjects: SavedProjectRecord[]
): string {
  const sameNameCount = existingProjects.filter((p) =>
    p.title.toLowerCase().startsWith(template.name.toLowerCase())
  ).length;
  return sameNameCount === 0 ? template.name : `${template.name} ${sameNameCount + 1}`;
}

export function buildTemplatePreviewData(
  templateId: string,
  existingProjects: SavedProjectRecord[]
): TemplatePreviewData {
  const template =
    VIDEO_PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? VIDEO_PROJECT_TEMPLATES[0];
  const blueprint = template.buildBlueprint('preview');
  const durationSec = Number(
    Math.max(template.targetDurationSec, getProjectDuration(blueprint.clips)).toFixed(1)
  );
  return {
    template,
    suggestedTitle: computeTemplateSuggestedTitle(template, existingProjects),
    durationSec,
    initialPlayhead: blueprint.initialPlayhead,
    tracks: blueprint.tracks,
    clips: blueprint.clips,
    groups: blueprint.groups,
    markers: blueprint.markers,
  };
}

export function createProjectFromTemplate(
  templateId: string,
  existingProjects: SavedProjectRecord[],
  nowMs: number = Date.now(),
  customTitle?: string
): SavedProjectRecord {
  const template =
    VIDEO_PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? VIDEO_PROJECT_TEMPLATES[0];
  const uid = `${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const { tracks, clips, groups, markers, initialPlayhead } = template.buildBlueprint(uid);
  const trimmedCustom = customTitle?.trim();
  const title = trimmedCustom
    ? trimmedCustom
    : computeTemplateSuggestedTitle(template, existingProjects);
  const durationSec = Number(getProjectDuration(clips).toFixed(1));

  return {
    id: `proj_${template.id}_${uid}`,
    title,
    aspectRatio: template.aspectRatio,
    tracks,
    clips,
    groups,
    markers,
    playhead: initialPlayhead,
    durationSec,
    progressPct: computeProjectProgress({
      clips,
      tracks,
      playhead: initialPlayhead,
      exportedCount: 0,
    }),
    createdAt: nowMs,
    updatedAt: nowMs,
    thumbnailSrc: template.thumbnailSrc,
    clipCount: clips.length,
    exportedCount: 0,
  };
}
