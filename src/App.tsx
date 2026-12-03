import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  FileVideo,
  Film,
  Gauge,
  Palette,
  Pipette,
  Sliders,
  Smile,
  Sparkles,
  Type,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AspectRatio,
  BezierCurvePoints,
  ClipGroup,
  ClipTransform,
  EasingType,
  EmojiAnimationType,
  EmojiStyleType,
  InsertPlacement,
  LeftVaultTab,
  MediaAsset,
  SavedGalleryItem,
  TextAnimationType,
  TextPresetType,
  TextStyleType,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TransitionType,
  VfxConfig,
} from './types/editor';
import type { EmojiStickerItem } from './engine/emojiLibrary';
import type { ExportResult } from './engine/exporter';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  DEFAULT_VFX,
  adjustClipDuration,
  alignClipsToBeatMarkers,
  appendClipAtBack,
  applyClipFadeEdit,
  applyTransitionBetweenClips,
  compactTrackGaps,
  computeAutoDuckKeyframes,
  detectBeatMarkerTimes,
  evaluateKeyframes,
  extractBeatMarkerTimes,
  findNearestBeatTime,
  findTimelineClipSeams,
  getProjectDuration,
  insertClipAtFront,
  insertClipAtTime,
  isClipCompatibleWithTrack,
  moveClipToTrackAndTime,
  nudgeClipStart,
  splitClipAtTime,
  toggleLockAllOtherTracks,
  type TimelineClipSeam,
} from './engine/timelineMath';
import { inspectMediaFileSpec } from './engine/formatInspector';
import { MediaElementCache } from './engine/compositor';
import { StudioAudioEngine } from './engine/audioEngine';
import {
  resetMixerTracks,
  updateTrackPanInList,
  updateTrackVolumeInList,
} from './engine/audioMixer';
import {
  analyzeMediaAudioLoudness,
  computeNormalizeGain,
  type LoudnessMetrics,
} from './engine/audioNormalizer';
import {
  INITIAL_TRACKS,
  createAmbientScoreWavUrl,
  createInitialAssets,
  createInitialClips,
  generateWaveform,
} from './engine/sampleProject';
import { TopBar } from './components/TopBar';
import { PreviewStage } from './components/PreviewStage';
import { TimelinePanel } from './components/TimelinePanel';
import { MediaVaultPanel } from './components/MediaVaultPanel';
import { FormatsModal } from './components/FormatsModal';
import { ExportModal } from './components/ExportModal';
import { TransitionLibraryModal } from './components/TransitionLibraryModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { ButtonNameHint } from './components/ButtonNameHint';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SplashScreen } from './components/SplashScreen';
import { HomeScreen } from './components/HomeScreen';
import { AddMediaModal } from './components/AddMediaModal';
import {
  SettingsStorageModal,
  type SettingsTab,
} from './components/SettingsStorageModal';
import { shouldSkipSplashFromSearch } from './engine/splashProgress';
import {
  AUTO_SAVE_INTERVAL_MS,
  clearAutoSaveSnapshots,
  computeProjectProgress,
  createNewBlankProjectRecord,
  deleteSavedProject,
  loadAutoSaveSnapshots,
  loadSavedProjects,
  savePeriodicAutoSaveSnapshot,
  upsertSavedProject,
  type AutoSaveSnapshotRecord,
  type SavedProjectRecord,
} from './engine/projectStorage';
import {
  archiveProjectRecord,
  deleteArchivedProject,
  formatArchiveSavings,
  loadArchivedProjects,
  parseProjectZipBytes,
  triggerArchiveZipDownload,
  unarchiveProjectRecord,
  upsertArchivedProject,
  type ArchivedProjectRecord,
} from './engine/projectArchive';
import { createProjectFromTemplate } from './engine/projectTemplates';
import {
  generateMediaProxyAsync,
  shouldGenerateProxy,
} from './engine/proxyGenerator';
import {
  deleteSelectedClips,
  moveSelectedClipsGroup,
} from './engine/timelineSelection';
import {
  AUTO_PERMISSION_STORAGE_KEY,
  buildSequentialPermissionQueue,
  detectAndroidRuntime,
  queryBrowserPermissionsState,
  requestRuntimePermission,
  resolveNextSequentialPermission,
  shouldTriggerAutoPermissionPopup,
  type AndroidPermissionSpec,
  type SequentialPermissionQueueState,
} from './engine/permissionsManager';
import {
  shouldEmitThrottledFrame,
  shouldRunThrottledAudioSync,
} from './engine/previewPerformance';
import {
  getStudioLanguageOption,
  loadSavedStudioLanguage,
  loadSavedStudioTheme,
  saveStudioLanguage,
  saveStudioTheme,
  type StudioLanguageId,
  type StudioThemeId,
} from './engine/studioPreferences';
import { AutoPermissionPopup } from './components/AutoPermissionPopup';
import { WatermarkAdModal } from './components/WatermarkAdModal';
import {
  getWatermarkSettings,
  getWatermarkStatus,
  setWatermarkEnabled,
  unlockWatermarkRemovalViaAd,
  type WatermarkSettings,
} from './engine/watermark';

interface EditorSnapshot {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  groups: ClipGroup[];
}

type AppScreenMode = 'splash' | 'home' | 'editor';

export default function App() {
  const [screenMode, setScreenMode] = useState<AppScreenMode>(() =>
    typeof window !== 'undefined' && shouldSkipSplashFromSearch(window.location.search)
      ? 'home'
      : 'splash'
  );
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>(() =>
    loadSavedProjects()
  );
  const [archivedProjects, setArchivedProjects] = useState<ArchivedProjectRecord[]>(() =>
    loadArchivedProjects()
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => savedProjects[0]?.id ?? 'proj_golden_horizon'
  );
  const [projectCreatedAt, setProjectCreatedAt] = useState<number>(
    () => savedProjects[0]?.createdAt ?? Date.now()
  );
  const [exportedCount, setExportedCount] = useState<number>(
    () => savedProjects[0]?.exportedCount ?? 0
  );

  const [projectTitle, setProjectTitle] = useState(
    () => savedProjects[0]?.title ?? 'Golden Horizon Reel'
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    () => savedProjects[0]?.aspectRatio ?? '16:9'
  );
  const [assets, setAssets] = useState<MediaAsset[]>(() => {
    const wavUrl = createAmbientScoreWavUrl(12);
    return createInitialAssets(wavUrl);
  });
  const [tracks, setTracks] = useState<TimelineTrack[]>(
    () => savedProjects[0]?.tracks ?? INITIAL_TRACKS
  );
  const [clips, setClips] = useState<TimelineClip[]>(
    () => savedProjects[0]?.clips ?? createInitialClips()
  );
  const [groups, setGroups] = useState<ClipGroup[]>(
    () => savedProjects[0]?.groups ?? []
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => savedProjects[0]?.clips?.[0]?.id ?? 'clip_v1_alpine'
  );
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>(() =>
    savedProjects[0]?.clips?.[0]?.id
      ? [savedProjects[0].clips[0].id]
      : ['clip_v1_alpine']
  );

  const [historyPast, setHistoryPast] = useState<EditorSnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<EditorSnapshot[]>([]);

  const [playhead, setPlayhead] = useState(() => savedProjects[0]?.playhead ?? 1.2);
  const livePlayheadRef = useRef(playhead);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [markers, setMarkers] = useState<TimelineMarker[]>(
    () =>
      savedProjects[0]?.markers ?? [
        { id: 'mk_intro', time: 0, label: 'Intro', color: '#22d3ee' },
        { id: 'mk_drop', time: 5.5, label: 'Scene Cut', color: '#22d3ee' },
      ]
  );
  const [clipboardClip, setClipboardClip] = useState<TimelineClip | null>(null);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(64);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridSnapEnabled, setGridSnapEnabled] = useState(true);
  const [beatSnapEnabled, setBeatSnapEnabled] = useState(false);
  const [rippleEnabled, setRippleEnabled] = useState(true);
  const [isNormalizingAudio, setIsNormalizingAudio] = useState(false);
  const [normalizeStatusMessage, setNormalizeStatusMessage] = useState<string | null>(null);
  const [showSafeMargins, setShowSafeMargins] = useState(false);
  const [showScopes, setShowScopes] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const [leftTab, setLeftTab] = useState<LeftVaultTab | null>(null);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'vault'>('none');

  const [formatsModalOpen, setFormatsModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [transitionLibraryOpen, setTransitionLibraryOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('storage');
  const detectedAndroidRuntime = useMemo(() => detectAndroidRuntime(), []);
  const [autoPermOpen, setAutoPermOpen] = useState(false);
  const [permissionQueue, setPermissionQueue] =
    useState<SequentialPermissionQueueState | null>(null);
  const lastAudioSyncMsRef = useRef<number>(0);
  const lastAudioSyncModeRef = useRef<string>('');
  const [studioTheme, setStudioTheme] = useState<StudioThemeId>(() => loadSavedStudioTheme());
  const [studioLanguage, setStudioLanguage] = useState<StudioLanguageId>(() =>
    loadSavedStudioLanguage()
  );

  const handleChangeStudioTheme = useCallback((nextTheme: StudioThemeId) => {
    setStudioTheme(saveStudioTheme(nextTheme));
  }, []);

  const handleChangeStudioLanguage = useCallback((nextLang: StudioLanguageId) => {
    setStudioLanguage(saveStudioLanguage(nextLang));
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const langOpt = getStudioLanguageOption(studioLanguage);
    document.documentElement.dataset.rornTheme = studioTheme;
    document.documentElement.lang = langOpt.id;
    document.documentElement.dir = langOpt.dir;
  }, [studioTheme, studioLanguage]);

  const initialWatermark = useMemo(() => getWatermarkStatus(), []);
  const [watermarkUnlocked, setWatermarkUnlocked] = useState(initialWatermark.unlocked);
  const [showWatermark, setShowWatermark] = useState(initialWatermark.watermarkEnabled);
  const [watermarkAdModalOpen, setWatermarkAdModalOpen] = useState(false);
  const [watermarkSettings] = useState<WatermarkSettings>(() =>
    getWatermarkSettings()
  );

  const handleRequestWatermarkAction = useCallback(() => {
    const current = getWatermarkStatus();
    if (!current.unlocked) {
      setWatermarkUnlocked(false);
      setShowWatermark(true);
      setWatermarkAdModalOpen(true);
      return;
    }
    const next = setWatermarkEnabled(!showWatermark);
    setWatermarkUnlocked(next.unlocked);
    setShowWatermark(next.watermarkEnabled);
  }, [showWatermark]);

  const handleWatermarkAdCompleted = useCallback((adUnitId: string) => {
    const next = unlockWatermarkRemovalViaAd(adUnitId);
    setWatermarkUnlocked(next.unlocked);
    setShowWatermark(next.watermarkEnabled);
    setWatermarkAdModalOpen(false);
  }, []);
  const [autoSaveSnapshots, setAutoSaveSnapshots] = useState<AutoSaveSnapshotRecord[]>(() =>
    loadAutoSaveSnapshots()
  );
  const [audioMixerOpen, setAudioMixerOpen] = useState(false);
  const [masterVolumePct, setMasterVolumePct] = useState(100);
  const [masterMuted, setMasterMuted] = useState(false);
  const [activeSeamId, setActiveSeamId] = useState<string | null>(null);
  const [isDraggingTransition, setIsDraggingTransition] = useState(false);
  const [addMediaModal, setAddMediaModal] = useState<{ open: boolean; mode: 'video' | 'audio' }>({
    open: false,
    mode: 'video',
  });
  const [savedGallery, setSavedGallery] = useState<SavedGalleryItem[]>([]);
  const [autoSaveState, setAutoSaveState] = useState<'saving' | 'saved'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(
    () => savedProjects[0]?.updatedAt ?? null
  );
  const savePulseTimerRef = useRef<number | null>(null);
  const skipNextSavePulseRef = useRef(false);
  const [globalMotionBlur, setGlobalMotionBlur] = useState<number>(50);
  const [proxyPlaybackEnabled, setProxyPlaybackEnabled] = useState<boolean>(true);
  const proxyStartedIdsRef = useRef<Set<string>>(new Set());
  const proxyBlobUrlsRef = useRef<string[]>([]);
  const stageThumbnailRef = useRef<(() => string | undefined) | null>(null);

  const [hoveredLutId, setHoveredLutId] = useState<string | null>(null);
  const [hoveredTransitionType, setHoveredTransitionType] = useState<TransitionType | null>(null);
  const [transitionPreviewProgress, setTransitionPreviewProgress] = useState(0.5);

  const cacheRef = useRef<MediaElementCache | null>(null);
  if (!cacheRef.current) {
    cacheRef.current = new MediaElementCache();
  }
  const audioRef = useRef<StudioAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new StudioAudioEngine();
  }

  const totalDuration = useMemo(() => Math.max(12, getProjectDuration(clips)), [clips]);
  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );
  const timelineSeams = useMemo(
    () => findTimelineClipSeams(clips, tracks),
    [clips, tracks]
  );

  useEffect(() => {
    if (!hoveredTransitionType || hoveredTransitionType === 'none') {
      setTransitionPreviewProgress(0.5);
      return;
    }
    let raf = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - startTs) % 950;
      setTransitionPreviewProgress(elapsed / 950);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hoveredTransitionType]);

  const previewLutOverride = useMemo(
    () =>
      hoveredLutId && selectedClip && selectedClip.kind !== 'audio'
        ? { clipId: selectedClip.id, lutId: hoveredLutId }
        : null,
    [hoveredLutId, selectedClip]
  );

  const previewTransitionOverride = useMemo(() => {
    if (!hoveredTransitionType || hoveredTransitionType === 'none') return null;
    const activeSeam =
      timelineSeams.find((s) => s.id === activeSeamId) ?? timelineSeams[0] ?? null;
    const targetClipId =
      transitionLibraryOpen && activeSeam
        ? activeSeam.rightClipId
        : selectedClip && selectedClip.kind !== 'audio'
        ? selectedClip.id
        : activeSeam?.rightClipId ?? null;
    if (!targetClipId) return null;
    return {
      clipId: targetClipId,
      type: hoveredTransitionType,
      progress: transitionPreviewProgress,
    };
  }, [
    hoveredTransitionType,
    transitionPreviewProgress,
    selectedClip,
    transitionLibraryOpen,
    timelineSeams,
    activeSeamId,
  ]);

  const selectSingleClip = useCallback((id: string | null) => {
    setSelectedClipId(id);
    setSelectedClipIds(id ? [id] : []);
  }, []);

  const handleSelectClips = useCallback((ids: string[], primaryId: string | null) => {
    setSelectedClipIds(ids);
    setSelectedClipId(primaryId);
    setNormalizeStatusMessage(null);
  }, []);

  const commitMutation = useCallback(
    (
      nextClips: TimelineClip[],
      nextTracks: TimelineTrack[] = tracks,
      nextGroups: ClipGroup[] = groups
    ) => {
      setHistoryPast((prev) => [...prev.slice(-29), { clips, tracks, groups }]);
      setHistoryFuture([]);
      setClips(nextClips);
      setTracks(nextTracks);
      setGroups(nextGroups);
    },
    [clips, tracks, groups]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const prev = historyPast[historyPast.length - 1];
    setHistoryFuture((f) => [{ clips, tracks, groups }, ...f]);
    setHistoryPast((p) => p.slice(0, -1));
    setClips(prev.clips);
    setTracks(prev.tracks);
    setGroups(prev.groups);
    const validIds = new Set(prev.clips.map((c) => c.id));
    setSelectedClipIds((ids) => {
      const kept = ids.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return prev.clips[0]?.id ? [prev.clips[0].id] : [];
    });
    setSelectedClipId((curr) =>
      curr && validIds.has(curr) ? curr : prev.clips[0]?.id ?? null
    );
  }, [historyPast, clips, tracks, groups]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryPast((p) => [...p, { clips, tracks, groups }]);
    setHistoryFuture((f) => f.slice(1));
    setClips(next.clips);
    setTracks(next.tracks);
    setGroups(next.groups);
    const validIds = new Set(next.clips.map((c) => c.id));
    setSelectedClipIds((ids) => {
      const kept = ids.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return next.clips[0]?.id ? [next.clips[0].id] : [];
    });
    setSelectedClipId((curr) =>
      curr && validIds.has(curr) ? curr : next.clips[0]?.id ?? null
    );
  }, [historyFuture, clips, tracks, groups]);

  useEffect(() => {
    if (!isPlaying) {
      livePlayheadRef.current = playhead;
    }
  }, [playhead, isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      audioRef.current?.pauseAll();
      cacheRef.current?.pauseAllVideos();
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiEmitTs = 0;
    const maxEnd = Math.max(0.5, getProjectDuration(clips));

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000) * playbackRate;
      lastTs = now;
      livePlayheadRef.current += dt;

      if (livePlayheadRef.current >= maxEnd) {
        if (loopEnabled) {
          livePlayheadRef.current = 0;
          lastUiEmitTs = now;
          setPlayhead(0);
        } else {
          livePlayheadRef.current = 0;
          setPlayhead(0);
          setIsPlaying(false);
          return;
        }
      } else if (shouldEmitThrottledFrame(lastUiEmitTs, now, 33)) {
        lastUiEmitTs = now;
        setPlayhead(Number(livePlayheadRef.current.toFixed(3)));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, clips, playbackRate, loopEnabled]);

  useEffect(() => {
    const modeSig = `${isPlaying}|${playbackRate}|${masterVolumePct}|${masterMuted}|${clips.length}|${tracks.length}`;
    const now = performance.now();
    const forceImmediate = !isPlaying || modeSig !== lastAudioSyncModeRef.current;
    if (!forceImmediate && !shouldRunThrottledAudioSync(lastAudioSyncMsRef.current, now, 95)) {
      return;
    }
    lastAudioSyncModeRef.current = modeSig;
    lastAudioSyncMsRef.current = now;
    audioRef.current?.syncPlayback(
      isPlaying,
      playhead,
      clips,
      tracks,
      assets,
      playbackRate,
      masterMuted ? 0 : masterVolumePct
    );
  }, [isPlaying, playhead, clips, tracks, assets, playbackRate, masterVolumePct, masterMuted]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  const handleSeek = useCallback((time: number) => {
    const clamped = Math.max(0, Number(time.toFixed(3)));
    livePlayheadRef.current = clamped;
    setPlayhead(clamped);
  }, []);

  const handleSplitAtPlayhead = useCallback(() => {
    const candidate =
      clips.find(
        (c) =>
          c.id === selectedClipId &&
          playhead > c.startTime + 0.2 &&
          playhead < c.startTime + c.duration - 0.2
      ) ??
      clips.find(
        (c) => playhead > c.startTime + 0.2 && playhead < c.startTime + c.duration - 0.2
      );

    if (!candidate) return;
    const splitResult = splitClipAtTime(candidate, playhead);
    if (!splitResult) return;

    const [left, right] = splitResult;
    const nextClips = clips.flatMap((c) => (c.id === candidate.id ? [left, right] : [c]));
    commitMutation(nextClips);
    selectSingleClip(right.id);
  }, [clips, selectedClipId, playhead, commitMutation, selectSingleClip]);

  const handleDeleteClip = useCallback(() => {
    const idsToDelete =
      selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : [];
    if (idsToDelete.length === 0) return;
    const next = deleteSelectedClips(clips, idsToDelete, rippleEnabled);
    commitMutation(next);
    selectSingleClip(next[0]?.id ?? null);
  }, [clips, selectedClipId, selectedClipIds, rippleEnabled, commitMutation, selectSingleClip]);

  const handleAddMarker = useCallback(() => {
    const t = Number(playhead.toFixed(2));
    setMarkers((prev) => {
      const filtered = prev.filter((m) => Math.abs(m.time - t) > 0.12);
      return [
        ...filtered,
        {
          id: `mk_${Date.now().toString(36)}`,
          time: t,
          label: `M${prev.length + 1}`,
          color: '#22d3ee',
        },
      ].sort((a, b) => a.time - b.time);
    });
  }, [playhead]);

  const handleRemoveMarker = useCallback((markerId: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== markerId));
  }, []);

  const detectAndBuildBeatMarkers = useCallback(
    (baseMarkers: TimelineMarker[]) => {
      const audioClip =
        (selectedClip && selectedClip.kind === 'audio' ? selectedClip : null) ??
        clips.find((c) => c.kind === 'audio') ??
        clips.find((c) => c.kind === 'video');
      if (!audioClip) {
        return {
          nextMarkers: baseMarkers,
          beatTimes: extractBeatMarkerTimes(baseMarkers),
          sourceClipId: null as string | null,
        };
      }
      const asset = assets.find((a) => a.id === audioClip.assetId);
      const detected = detectBeatMarkerTimes(
        asset?.waveform,
        audioClip.startTime,
        audioClip.duration,
        0.8,
        12
      );
      const next = [...baseMarkers.filter((m) => !m.id.startsWith('mk_beat_'))];
      detected.forEach((time, idx) => {
        if (!next.some((m) => Math.abs(m.time - time) < 0.25)) {
          next.push({
            id: `mk_beat_${idx}_${Math.round(time * 100)}`,
            time,
            label: `Beat ${idx + 1}`,
            color: '#f97316',
          });
        }
      });
      next.sort((a, b) => a.time - b.time);
      return {
        nextMarkers: next,
        beatTimes: extractBeatMarkerTimes(next),
        sourceClipId: audioClip.kind === 'audio' ? audioClip.id : null,
      };
    },
    [selectedClip, clips, assets]
  );

  const handleAutoBeatMarkers = useCallback(() => {
    const { nextMarkers, beatTimes, sourceClipId } = detectAndBuildBeatMarkers(markers);
    setMarkers(nextMarkers);
    if (beatSnapEnabled && beatTimes.length > 0) {
      const aligned = alignClipsToBeatMarkers({
        clips,
        tracks,
        beatTimes,
        excludeClipIds: sourceClipId ? [sourceClipId] : [],
        preserveOriginClips: true,
      });
      if (aligned.some((c, i) => c.startTime !== clips[i]?.startTime)) {
        commitMutation(aligned);
      }
    }
  }, [markers, detectAndBuildBeatMarkers, beatSnapEnabled, clips, tracks, commitMutation]);

  const handleToggleBeatSnap = useCallback(() => {
    const nextEnabled = !beatSnapEnabled;
    setBeatSnapEnabled(nextEnabled);
    if (!nextEnabled) return;

    let beatTimes = extractBeatMarkerTimes(markers);
    let sourceClipId: string | null =
      clips.find((c) => c.kind === 'audio' && c.startTime <= 0.001)?.id ?? null;

    if (beatTimes.length === 0) {
      const detected = detectAndBuildBeatMarkers(markers);
      setMarkers(detected.nextMarkers);
      beatTimes = detected.beatTimes;
      sourceClipId = detected.sourceClipId ?? sourceClipId;
    }

    if (beatTimes.length > 0) {
      const aligned = alignClipsToBeatMarkers({
        clips,
        tracks,
        beatTimes,
        excludeClipIds: sourceClipId ? [sourceClipId] : [],
        preserveOriginClips: true,
      });
      if (aligned.some((c, i) => c.startTime !== clips[i]?.startTime)) {
        commitMutation(aligned);
      }
    }
  }, [beatSnapEnabled, markers, clips, tracks, detectAndBuildBeatMarkers, commitMutation]);

  useEffect(() => {
    if (screenMode !== 'editor') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        if (selectedClip) {
          setClipboardClip(selectedClip);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        if (clipboardClip) {
          e.preventDefault();
          const pasted: TimelineClip = {
            ...clipboardClip,
            id: `${clipboardClip.id}_paste_${Date.now().toString(36)}`,
            name: `${clipboardClip.name} Copy`,
            startTime: Number(playhead.toFixed(3)),
            keyframes: clipboardClip.keyframes.map((k) => ({ ...k })),
            audioKeyframes: (clipboardClip.audioKeyframes ?? []).map((k) => ({ ...k })),
            transform: { ...clipboardClip.transform },
            colorGrade: { ...clipboardClip.colorGrade },
            vfx: { ...clipboardClip.vfx },
            chromaKey: { ...clipboardClip.chromaKey },
            transitionIn: { ...clipboardClip.transitionIn },
            audio: { ...clipboardClip.audio },
            ...(clipboardClip.textConfig ? { textConfig: { ...clipboardClip.textConfig } } : {}),
            ...(clipboardClip.emojiConfig ? { emojiConfig: { ...clipboardClip.emojiConfig } } : {}),
          };
          commitMutation([...clips, pasted]);
          setSelectedClipId(pasted.id);
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setPlayhead((t) => Math.max(0, Number((t - 1 / 30).toFixed(3))));
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setPlayhead((t) => Math.min(totalDuration, Number((t + 1 / 30).toFixed(3))));
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleAddMarker();
      } else if (e.key.toLowerCase() === 'l' && !e.metaKey && !e.ctrlKey) {
        setPlaybackRate((r) => (r < 1 ? 1 : r < 1.5 ? 1.5 : 2));
        setIsPlaying(true);
      } else if (e.key.toLowerCase() === 'k' && !e.metaKey && !e.ctrlKey) {
        setIsPlaying(false);
        setPlaybackRate(1);
      } else if (e.key.toLowerCase() === 'j' && !e.metaKey && !e.ctrlKey) {
        setPlaybackRate(0.5);
        setIsPlaying(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipIds.length > 0 || selectedClipId) {
          e.preventDefault();
          handleDeleteClip();
        }
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    totalDuration,
    selectedClipId,
    selectedClipIds,
    selectedClip,
    clipboardClip,
    clips,
    playhead,
    commitMutation,
    handleSplitAtPlayhead,
    handleDeleteClip,
    handleAddMarker,
    handleUndo,
    handleRedo,
    screenMode,
  ]);

  const handleUpdateClip = useCallback(
    (clipId: string, updater: (prev: TimelineClip) => TimelineClip) => {
      setClips((prev) => prev.map((c) => (c.id === clipId ? updater(c) : c)));
    },
    []
  );

  const handleAdjustDuration = useCallback(
    (clipId: string, newDuration: number) => {
      setClips((prev) =>
        prev.map((c) => (c.id === clipId ? adjustClipDuration(c, newDuration) : c))
      );
    },
    []
  );

  const handleNudgeClip = useCallback(
    (deltaFrames: number) => {
      if (!selectedClipId) return;
      const nextClips = clips.map((c) =>
        c.id === selectedClipId ? nudgeClipStart(c, deltaFrames, 30) : c
      );
      commitMutation(nextClips);
    },
    [clips, selectedClipId, commitMutation]
  );

  const createTrackInsertSpec = useCallback(
    (kind: 'video' | 'audio', baseTracks: TimelineTrack[]): { newTrack: TimelineTrack; nextTracks: TimelineTrack[] } => {
      if (kind === 'video') {
        const videoCount = baseTracks.filter(
          (t) => t.type === 'video' || t.type === 'overlay'
        ).length;
        const nextNum = videoCount + 1;
        const newTrack: TimelineTrack = {
          id: `track_v${nextNum}_${Date.now().toString(36).slice(-3)}`,
          type: 'overlay',
          role: 'overlay',
          label: `V${nextNum} Sub-Vid`,
          muted: false,
          locked: false,
          hidden: false,
        };
        const titleIdx = baseTracks.findIndex((t) => t.type === 'text');
        const nextTracks = [...baseTracks];
        nextTracks.splice(titleIdx >= 0 ? titleIdx + 1 : 0, 0, newTrack);
        return { newTrack, nextTracks };
      }
      const audioCount = baseTracks.filter((t) => t.type === 'audio').length;
      const nextNum = audioCount + 1;
      const newTrack: TimelineTrack = {
        id: `track_a${nextNum}_${Date.now().toString(36).slice(-3)}`,
        type: 'audio',
        role: nextNum === 3 ? 'voiceover' : 'music',
        label: `A${nextNum} ${nextNum === 3 ? 'Voiceover' : 'Audio'}`,
        muted: false,
        locked: false,
        hidden: false,
      };
      return { newTrack, nextTracks: [...baseTracks, newTrack] };
    },
    []
  );

  const handleAddTrack = useCallback(
    (kind: 'video' | 'audio') => {
      const { nextTracks } = createTrackInsertSpec(kind, tracks);
      commitMutation(clips, nextTracks);
    },
    [clips, tracks, createTrackInsertSpec, commitMutation]
  );

  const handleAddKeyframe = useCallback(
    (clipId: string, easing: EasingType, bezier?: BezierCurvePoints) => {
      const target = clips.find((c) => c.id === clipId);
      if (!target) return;
      const localTime = Number(
        Math.max(0, Math.min(target.duration, playhead - target.startTime)).toFixed(3)
      );
      const currentTf = evaluateKeyframes(target, localTime);
      const newKf = {
        id: `kf_${Date.now().toString(36)}`,
        time: localTime,
        easing,
        ...(bezier ? { bezier: [...bezier] as BezierCurvePoints } : {}),
        x: currentTf.x,
        y: currentTf.y,
        scale: currentTf.scale,
        rotation: currentTf.rotation,
        opacity: currentTf.opacity,
      };
      const filtered = target.keyframes.filter((k) => Math.abs(k.time - localTime) > 0.08);
      const nextClips = clips.map((c) =>
        c.id === clipId
          ? { ...c, keyframes: [...filtered, newKf].sort((a, b) => a.time - b.time) }
          : c
      );
      commitMutation(nextClips);
    },
    [clips, playhead, commitMutation]
  );

  const handleUpdateKeyframe = useCallback(
    (
      clipId: string,
      keyframeId: string,
      patch: { easing?: EasingType; bezier?: BezierCurvePoints }
    ) => {
      setClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c;
          return {
            ...c,
            keyframes: c.keyframes.map((k) =>
              k.id === keyframeId
                ? {
                    ...k,
                    ...(patch.easing !== undefined ? { easing: patch.easing } : {}),
                    ...(patch.bezier !== undefined
                      ? { bezier: [...patch.bezier] as BezierCurvePoints }
                      : {}),
                  }
                : k
            ),
          };
        })
      );
    },
    []
  );

  const handleRemoveKeyframe = useCallback(
    (clipId: string, keyframeId: string) => {
      const nextClips = clips.map((c) =>
        c.id === clipId
          ? { ...c, keyframes: c.keyframes.filter((k) => k.id !== keyframeId) }
          : c
      );
      commitMutation(nextClips);
    },
    [clips, commitMutation]
  );

  const handleAddAudioKeyframe = useCallback(
    (clipId: string) => {
      const target = clips.find((c) => c.id === clipId);
      if (!target) return;
      const localTime = Number(
        Math.max(0, Math.min(target.duration, playhead - target.startTime)).toFixed(3)
      );
      const newAkf = {
        id: `akf_${Date.now().toString(36)}`,
        time: localTime,
        easing: 'linear' as EasingType,
        volume: target.audio.volume,
        pan: target.audio.pan ?? 0,
      };
      const existing = (target.audioKeyframes ?? []).filter(
        (k) => Math.abs(k.time - localTime) > 0.08
      );
      const nextClips = clips.map((c) =>
        c.id === clipId
          ? { ...c, audioKeyframes: [...existing, newAkf].sort((a, b) => a.time - b.time) }
          : c
      );
      commitMutation(nextClips);
    },
    [clips, playhead, commitMutation]
  );

  const handleRemoveAudioKeyframe = useCallback(
    (clipId: string, keyframeId: string) => {
      const nextClips = clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              audioKeyframes: (c.audioKeyframes ?? []).filter((k) => k.id !== keyframeId),
            }
          : c
      );
      commitMutation(nextClips);
    },
    [clips, commitMutation]
  );

  const handleFreezeFrame = useCallback(
    (clipId: string) => {
      const target = clips.find((c) => c.id === clipId);
      if (!target) return;
      const localOffset = Math.max(0, playhead - target.startTime);
      const freezeClip: TimelineClip = {
        ...target,
        id: `clip_freeze_${Date.now().toString(36)}`,
        name: `${target.name} (Freeze)`,
        startTime: Number((target.startTime + target.duration).toFixed(3)),
        duration: 2.5,
        sourceOffset: Number((target.sourceOffset + localOffset * target.speed).toFixed(3)),
        speed: 1,
        freezeFrame: true,
        keyframes: [],
        audioKeyframes: [],
      };
      commitMutation([...clips, freezeClip]);
      setSelectedClipId(freezeClip.id);
    },
    [clips, playhead, commitMutation]
  );

  const handleAddAssetToTimeline = useCallback(
    (
      asset: MediaAsset,
      trackId: string,
      placement: InsertPlacement = 'back',
      explicitTime?: number,
      overrideTracks?: TimelineTrack[]
    ) => {
      const activeTracks = overrideTracks ?? tracks;
      const requestedTrack = activeTracks.find((t) => t.id === trackId);
      const dummyClipForTrackCheck = { kind: asset.kind } as TimelineClip;
      const targetTrack =
        requestedTrack && isClipCompatibleWithTrack(dummyClipForTrackCheck, requestedTrack)
          ? requestedTrack
          : activeTracks.find((t) => isClipCompatibleWithTrack(dummyClipForTrackCheck, t)) ??
            activeTracks[0];

      const resolvedTrackId = targetTrack?.id ?? trackId;
      const isOverlay = targetTrack?.type === 'overlay';
      const rawStart =
        explicitTime !== undefined
          ? explicitTime
          : placement === 'time' || isOverlay || asset.audioSubType === 'sfx' || asset.audioSubType === 'voiceover'
          ? playhead
          : 0;
      const beatTimes = beatSnapEnabled ? extractBeatMarkerTimes(markers) : [];
      const defaultStart =
        beatSnapEnabled && beatTimes.length > 0 && (placement === 'time' || explicitTime !== undefined)
          ? findNearestBeatTime(rawStart, beatTimes).time
          : rawStart;

      const newClip: TimelineClip = {
        id: `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        assetId: asset.id,
        trackId: resolvedTrackId,
        name: asset.name.replace(/\.[^.]+$/, ''),
        kind: asset.kind,
        startTime: Number(defaultStart.toFixed(3)),
        duration: Math.max(0.45, Math.min(60, asset.duration || 5)),
        sourceOffset: 0,
        speed: 1,
        speedRamp: 'none',
        reversed: false,
        freezeFrame: false,
        blendMode: 'source-over',
        transform: isOverlay
          ? { ...DEFAULT_TRANSFORM, scale: 0.45, x: 0.25, y: 0.2 }
          : { ...DEFAULT_TRANSFORM },
        keyframes: [],
        audioKeyframes: [],
        colorGrade: { ...DEFAULT_COLOR_GRADE },
        vfx: { ...DEFAULT_VFX },
        chromaKey: { ...DEFAULT_CHROMA_KEY },
        transitionIn: { type: 'none', duration: 0.5 },
        audio: { ...DEFAULT_AUDIO_CONFIG },
      };

      let nextClips: TimelineClip[];
      if (placement === 'front') {
        nextClips = insertClipAtFront(clips, newClip, resolvedTrackId);
        setPlayhead(0);
      } else if (placement === 'back') {
        nextClips = appendClipAtBack(clips, newClip, resolvedTrackId);
      } else {
        nextClips = insertClipAtTime(
          clips,
          newClip,
          resolvedTrackId,
          defaultStart,
          rippleEnabled && targetTrack?.type === 'video'
        );
      }

      commitMutation(nextClips, activeTracks);
      setSelectedClipId(newClip.id);
      setMobileSheet('none');
    },
    [clips, tracks, playhead, rippleEnabled, beatSnapEnabled, markers, commitMutation]
  );

  const handleDropAsset = useCallback(
    (assetId: string, trackId: string, placement: InsertPlacement, startTime: number) => {
      const asset = assets.find((a) => a.id === assetId);
      if (!asset) return;
      handleAddAssetToTimeline(asset, trackId, placement, startTime);
    },
    [assets, handleAddAssetToTimeline]
  );

  const decodeRealAssetWaveform = useCallback((assetId: string, url: string) => {
    analyzeMediaAudioLoudness(url)
      .then((metrics) => {
        if (metrics.waveform?.length) {
          setAssets((prev) =>
            prev.map((a) => (a.id === assetId ? { ...a, waveform: metrics.waveform } : a))
          );
        }
      })
      .catch(() => {
        // Ignore silent video containers or decode failures
      });
  }, []);

  const normalizeAudioClips = useCallback(
    async (
      predicate: (clip: TimelineClip) => boolean,
      targetLufs: number,
      preventClipping = true
    ) => {
      const candidates = clips.filter(predicate);
      if (candidates.length === 0) {
        setNormalizeStatusMessage('No audio-bearing clips matched for normalization.');
        return;
      }

      setIsNormalizingAudio(true);
      setNormalizeStatusMessage(null);
      try {
        const assetMap = new Map(assets.map((a) => [a.id, a]));
        const metricsCache = new Map<string, LoudnessMetrics>();
        const updatedWaveforms = new Map<string, number[]>();
        let normalizedCount = 0;
        let lastSummary = '';

        const nextClips = await Promise.all(
          clips.map(async (clip) => {
            if (!predicate(clip)) return clip;
            const asset = assetMap.get(clip.assetId);
            if (!asset || !asset.src || asset.kind === 'image' || clip.kind === 'text') {
              return clip;
            }

            let metrics = metricsCache.get(asset.id);
            if (!metrics) {
              try {
                metrics = await analyzeMediaAudioLoudness(asset.src);
                metricsCache.set(asset.id, metrics);
                updatedWaveforms.set(asset.id, metrics.waveform);
              } catch {
                return clip;
              }
            }

            const result = computeNormalizeGain(
              metrics.integratedLufs,
              targetLufs,
              metrics.truePeakDb,
              preventClipping
            );

            const ratio = result.volumePercent / Math.max(1, clip.audio.volume || 100);
            const scaledKeyframes = (clip.audioKeyframes ?? []).map((akf) => ({
              ...akf,
              volume: Math.max(0, Math.min(500, Math.round(akf.volume * ratio))),
            }));

            normalizedCount += 1;
            const sign = result.gainDb >= 0 ? '+' : '';
            lastSummary = `Normalized ${clip.name}: ${metrics.integratedLufs} LUFS -> ${result.projectedLufs} LUFS (${sign}${result.gainDb} dB, ${result.volumePercent}%)${result.peakLimited ? ' · Peak Limited' : ''}`;

            return {
              ...clip,
              audio: {
                ...clip.audio,
                volume: result.volumePercent,
                measuredLufs: metrics.integratedLufs,
                targetLufs: result.projectedLufs,
                peakDb: metrics.truePeakDb,
              },
              audioKeyframes: scaledKeyframes,
            };
          })
        );

        if (updatedWaveforms.size > 0) {
          setAssets((prev) =>
            prev.map((a) =>
              updatedWaveforms.has(a.id) ? { ...a, waveform: updatedWaveforms.get(a.id) } : a
            )
          );
        }

        if (normalizedCount > 0) {
          commitMutation(nextClips);
          setNormalizeStatusMessage(
            normalizedCount === 1
              ? lastSummary
              : `Normalized ${normalizedCount} clips to ${targetLufs} LUFS target.`
          );
        } else {
          setNormalizeStatusMessage('Selected clip has no decodable audio stream.');
        }
      } finally {
        setIsNormalizingAudio(false);
      }
    },
    [clips, assets, commitMutation]
  );

  const handleVoiceoverRecorded = useCallback(
    (blob: Blob, durationSec: number) => {
      const url = URL.createObjectURL(blob);
      const assetId = `asset_vo_${Date.now().toString(36)}`;
      const voAsset: MediaAsset = {
        id: assetId,
        name: `Voiceover_${new Date().toLocaleTimeString().replace(/[: ]/g, '')}.webm`,
        src: url,
        kind: 'audio',
        audioSubType: 'voiceover',
        duration: durationSec,
        width: 0,
        height: 0,
        sizeBytes: blob.size,
        waveform: generateWaveform(blob.size % 89, 36),
        formatInfo: inspectMediaFileSpec('voiceover.webm', blob.type || 'audio/webm'),
      };
      setAssets((prev) => [voAsset, ...prev]);
      decodeRealAssetWaveform(assetId, url);
      let nextTracks = tracks;
      let targetAudio = tracks.find((t) => t.role === 'voiceover')?.id;
      if (!targetAudio) {
        const audioCount = tracks.filter((t) => t.type === 'audio').length + 1;
        const newVoTrack: TimelineTrack = {
          id: `track_a_vo_${Date.now().toString(36)}`,
          type: 'audio',
          role: 'voiceover',
          label: `A${audioCount} Voiceover`,
          muted: false,
          locked: false,
          hidden: false,
          volume: 100,
          pan: 0,
        };
        nextTracks = [...tracks, newVoTrack];
        setTracks(nextTracks);
        targetAudio = newVoTrack.id;
      }
      handleAddAssetToTimeline(voAsset, targetAudio, 'time', undefined, nextTracks);
    },
    [tracks, handleAddAssetToTimeline, decodeRealAssetWaveform]
  );

  const handleImportFiles = useCallback(
    async (
      fileList: FileList | File[],
      preferredTrackId?: string,
      preferredStartTime?: number,
      preferredPlacement?: InsertPlacement,
      overrideTracks?: TimelineTrack[]
    ) => {
      const files = Array.from(fileList);
      const activeTracks = overrideTracks ?? tracks;
      for (const file of files) {
        const headerSlice = file.slice(0, 32);
        const buf = await headerSlice.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const formatInfo = inspectMediaFileSpec(file.name, file.type, bytes);
        const objectUrl = URL.createObjectURL(file);

        let duration = formatInfo.category === 'image' ? 5 : 8;
        let width = 1920;
        let height = 1080;

        if (formatInfo.category === 'video' && formatInfo.nativePlayable) {
          await new Promise<void>((resolve) => {
            const vid = document.createElement('video');
            vid.preload = 'metadata';
            const timer = setTimeout(() => resolve(), 1500);
            vid.onloadedmetadata = () => {
              clearTimeout(timer);
              if (Number.isFinite(vid.duration) && vid.duration > 0) {
                duration = Number(vid.duration.toFixed(2));
              }
              if (vid.videoWidth > 0) {
                width = vid.videoWidth;
                height = vid.videoHeight;
              }
              resolve();
            };
            vid.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            vid.src = objectUrl;
          });
        } else if (formatInfo.category === 'image') {
          await new Promise<void>((resolve) => {
            const img = new Image();
            const timer = setTimeout(() => resolve(), 1200);
            img.onload = () => {
              clearTimeout(timer);
              if (img.naturalWidth > 0) width = img.naturalWidth;
              if (img.naturalHeight > 0) height = img.naturalHeight;
              resolve();
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            img.src = objectUrl;
          });
        } else if (formatInfo.category === 'audio') {
          await new Promise<void>((resolve) => {
            const aud = document.createElement('audio');
            aud.preload = 'metadata';
            const timer = setTimeout(() => resolve(), 1500);
            aud.onloadedmetadata = () => {
              clearTimeout(timer);
              if (Number.isFinite(aud.duration) && aud.duration > 0) {
                duration = Number(aud.duration.toFixed(2));
              }
              resolve();
            };
            aud.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            aud.src = objectUrl;
          });
        }

        const assetId = `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const isHighRes = shouldGenerateProxy({
          kind: formatInfo.category,
          width,
          height,
          sizeBytes: file.size,
          formatInfo,
        });
        const newAsset: MediaAsset = {
          id: assetId,
          name: file.name,
          src: objectUrl,
          kind: formatInfo.category,
          duration,
          width,
          height,
          sizeBytes: file.size,
          formatInfo,
          proxyStatus: isHighRes ? 'queued' : 'none',
          waveform: formatInfo.category === 'audio' ? generateWaveform(file.size % 97, 48) : undefined,
        };

        setAssets((prev) => [newAsset, ...prev]);
        if (formatInfo.category === 'audio' || formatInfo.category === 'video') {
          decodeRealAssetWaveform(assetId, objectUrl);
        }
        const targetTrack =
          preferredTrackId ??
          (formatInfo.category === 'audio'
            ? activeTracks.find((t) => t.type === 'audio')?.id ?? 'track_a1'
            : activeTracks.find((t) => t.type === 'video')?.id ?? 'track_v1');
        const resolvedPlacement: InsertPlacement =
          preferredPlacement ?? (preferredStartTime !== undefined ? 'time' : 'back');
        handleAddAssetToTimeline(
          newAsset,
          targetTrack,
          resolvedPlacement,
          preferredStartTime,
          activeTracks
        );
      }
    },
    [tracks, handleAddAssetToTimeline, decodeRealAssetWaveform]
  );

  const resolveOverlayTrack = useCallback(
    (
      baseTracks: TimelineTrack[],
      currentClips: TimelineClip[],
      startTime: number,
      duration: number,
      kindLabel: 'Titles' | 'Stickers'
    ): { trackId: string; nextTracks: TimelineTrack[] } => {
      const endTime = startTime + duration;
      const isLaneFree = (tid: string) =>
        !currentClips.some(
          (c) =>
            c.trackId === tid &&
            c.startTime < endTime - 0.05 &&
            c.startTime + c.duration > startTime + 0.05
        );

      const textTrackCandidates = baseTracks.filter((t) => t.type === 'text');
      const freeText = textTrackCandidates.find((t) => isLaneFree(t.id));
      if (freeText) {
        return { trackId: freeText.id, nextTracks: baseTracks };
      }

      const nextNum = textTrackCandidates.length + 1;
      const newTrack: TimelineTrack = {
        id: `track_t${nextNum}_${Date.now().toString(36).slice(-3)}`,
        type: 'text',
        role: 'titles',
        label: `T${nextNum} ${kindLabel}`,
        muted: false,
        locked: false,
        hidden: false,
      };
      return { trackId: newTrack.id, nextTracks: [newTrack, ...baseTracks] };
    },
    []
  );

  const handleAddTextClip = useCallback(
    (preset: TextPresetType) => {
      const defaults: Record<
        TextPresetType,
        {
          text: string;
          subtitle?: string;
          fontSize: number;
          y: number;
          anim: TextAnimationType;
          style: TextStyleType;
          color: string;
          bgColor: string;
          bgOpacity: number;
          strokeColor: string;
        }
      > = {
        title: {
          text: 'CHAPTER ONE',
          subtitle: '4K Cinema Edit',
          fontSize: 68,
          y: 0,
          anim: 'fade',
          style: 'clean',
          color: '#F9FAFB',
          bgColor: '#090A0D',
          bgOpacity: 0.45,
          strokeColor: '#000000',
        },
        lowerThird: {
          text: 'DIRECTOR CUT',
          subtitle: 'RORN Mobile Studio',
          fontSize: 48,
          y: 0.28,
          anim: 'slideUp',
          style: 'badge',
          color: '#F9FAFB',
          bgColor: '#090A0D',
          bgOpacity: 0.72,
          strokeColor: '#000000',
        },
        subtitle: {
          text: 'Every frame graded in real time',
          fontSize: 38,
          y: 0.34,
          anim: 'typewriter',
          style: 'clean',
          color: '#F9FAFB',
          bgColor: '#090A0D',
          bgOpacity: 0.55,
          strokeColor: '#000000',
        },
        kinetic: {
          text: 'ULTRA 60FPS',
          fontSize: 72,
          y: 0,
          anim: 'pop',
          style: 'outline',
          color: '#FACC15',
          bgColor: '#090A0D',
          bgOpacity: 0,
          strokeColor: '#090A0D',
        },
        glassCard: {
          text: 'STUDIO EDITION',
          subtitle: 'Pro Graded 2026',
          fontSize: 54,
          y: 0.08,
          anim: 'bounce',
          style: 'glass',
          color: '#E0F2FE',
          bgColor: '#0F172A',
          bgOpacity: 0.65,
          strokeColor: '#38BDF8',
        },
        neonCyber: {
          text: 'NEON PULSE',
          subtitle: 'Live VFX Engine',
          fontSize: 64,
          y: -0.05,
          anim: 'glitch',
          style: 'neon',
          color: '#22D3EE',
          bgColor: '#090A0D',
          bgOpacity: 0.25,
          strokeColor: '#EC4899',
        },
      };
      const d = defaults[preset];
      const startTime = Number(playhead.toFixed(3));
      const duration = 3.5;
      const { trackId, nextTracks } = resolveOverlayTrack(
        tracks,
        clips,
        startTime,
        duration,
        'Titles'
      );
      const clip: TimelineClip = {
        id: `clip_text_${Date.now().toString(36)}`,
        assetId: 'text_builtin',
        trackId,
        name: `Title: ${d.text}`,
        kind: 'text',
        startTime,
        duration,
        sourceOffset: 0,
        speed: 1,
        speedRamp: 'none',
        reversed: false,
        freezeFrame: false,
        blendMode: 'source-over',
        transform: { ...DEFAULT_TRANSFORM, y: d.y },
        keyframes: [],
        audioKeyframes: [],
        colorGrade: { ...DEFAULT_COLOR_GRADE },
        vfx: { ...DEFAULT_VFX },
        chromaKey: { ...DEFAULT_CHROMA_KEY },
        transitionIn: { type: 'none', duration: 0.3 },
        audio: { ...DEFAULT_AUDIO_CONFIG },
        textConfig: {
          text: d.text,
          subtitle: d.subtitle,
          fontFamily: 'Plus Jakarta Sans',
          fontSize: d.fontSize,
          fontWeight: preset === 'kinetic' || preset === 'neonCyber' ? '900' : '700',
          letterSpacing: preset === 'title' ? 2 : 0,
          textStyle: d.style,
          color: d.color,
          bgColor: d.bgColor,
          bgOpacity: d.bgOpacity,
          strokeColor: d.strokeColor,
          animation: d.anim,
          preset,
        },
      };
      commitMutation([...clips, clip], nextTracks);
      setSelectedClipId(clip.id);
      setLeftTab('titles');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheet('vault');
      }
    },
    [clips, tracks, playhead, commitMutation, resolveOverlayTrack]
  );

  const handleAddEmojiClip = useCallback(
    (item: EmojiStickerItem, style: EmojiStyleType, animation: EmojiAnimationType) => {
      const startTime = Number(playhead.toFixed(3));
      const duration = 3.5;
      const { trackId, nextTracks } = resolveOverlayTrack(
        tracks,
        clips,
        startTime,
        duration,
        'Stickers'
      );
      const clip: TimelineClip = {
        id: `clip_emoji_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`,
        assetId: `emoji_${item.id}`,
        trackId,
        name: item.label,
        kind: 'emoji',
        startTime,
        duration,
        sourceOffset: 0,
        speed: 1,
        speedRamp: 'none',
        reversed: false,
        freezeFrame: false,
        blendMode: 'source-over',
        transform: { ...DEFAULT_TRANSFORM, y: -0.05 },
        keyframes: [],
        audioKeyframes: [],
        colorGrade: { ...DEFAULT_COLOR_GRADE },
        vfx: { ...DEFAULT_VFX },
        chromaKey: { ...DEFAULT_CHROMA_KEY },
        transitionIn: { type: 'none', duration: 0.35 },
        audio: { ...DEFAULT_AUDIO_CONFIG },
        emojiConfig: {
          emoji: item.emoji,
          label: item.label,
          style,
          animation,
          size: 116,
          glowColor: item.defaultGlow,
          bgColor: '#0F172A',
        },
      };
      commitMutation([...clips, clip], nextTracks);
      setSelectedClipId(clip.id);
      setLeftTab('emoji');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheet('vault');
      }
    },
    [clips, tracks, playhead, commitMutation, resolveOverlayTrack]
  );

  const handleApplyTransitionToSeam = useCallback(
    (seam: TimelineClipSeam, type: TransitionType, duration: number) => {
      const nextClips = applyTransitionBetweenClips(
        clips,
        seam.rightClipId,
        type,
        duration,
        seam.leftClipId
      );
      commitMutation(nextClips);
      setSelectedClipId(seam.rightClipId);
      setActiveSeamId(seam.id);
      setPlayhead(Number((seam.time + Math.min(0.28, duration * 0.38)).toFixed(3)));
    },
    [clips, commitMutation]
  );

  const handlePlayTransitionPreview = useCallback(() => {
    if (!selectedClip || selectedClip.kind === 'audio') return;
    setPlayhead(selectedClip.startTime);
    setIsPlaying(true);
  }, [selectedClip]);

  const handleDuplicateClip = useCallback(() => {
    if (!selectedClip) return;
    const dup: TimelineClip = {
      ...selectedClip,
      id: `${selectedClip.id}_dup_${Date.now().toString(36)}`,
      name: `${selectedClip.name} Copy`,
      startTime: Number((selectedClip.startTime + selectedClip.duration).toFixed(3)),
      keyframes: selectedClip.keyframes.map((k) => ({ ...k })),
      audioKeyframes: (selectedClip.audioKeyframes ?? []).map((k) => ({ ...k })),
      transform: { ...selectedClip.transform },
      colorGrade: { ...selectedClip.colorGrade },
      vfx: { ...selectedClip.vfx },
      chromaKey: { ...selectedClip.chromaKey },
      ...(selectedClip.neon ? { neon: { ...selectedClip.neon } } : {}),
      transitionIn: { ...selectedClip.transitionIn },
      audio: { ...selectedClip.audio },
      ...(selectedClip.textConfig ? { textConfig: { ...selectedClip.textConfig } } : {}),
      ...(selectedClip.emojiConfig ? { emojiConfig: { ...selectedClip.emojiConfig } } : {}),
    };
    commitMutation([...clips, dup]);
    setSelectedClipId(dup.id);
  }, [selectedClip, clips, commitMutation]);

  const handleMoveClip = useCallback(
    (clipId: string, newStartTime: number, targetTrackId?: string) => {
      setClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c;
          if (targetTrackId) {
            const tr = tracks.find((t) => t.id === targetTrackId);
            if (tr) return moveClipToTrackAndTime(c, tr, newStartTime);
          }
          return { ...c, startTime: newStartTime };
        })
      );
    },
    [tracks]
  );

  const handleMoveSelectedClips = useCallback(
    (
      anchorClipId: string,
      targetAnchorStart: number,
      origStartsById: Record<string, number>
    ) => {
      setClips((prev) =>
        moveSelectedClipsGroup({
          clips: prev,
          selectedIds: Object.keys(origStartsById),
          anchorClipId,
          targetAnchorStart,
          origStartsById,
        })
      );
    },
    []
  );

  const handleTrimClip = useCallback(
    (clipId: string, newStart: number, newDur: number, newOffset: number) => {
      setClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? { ...c, startTime: newStart, duration: newDur, sourceOffset: newOffset }
            : c
        )
      );
    },
    []
  );

  const handleChangeClipFade = useCallback(
    (clipId: string, edge: 'fadeIn' | 'fadeOut', seconds: number) => {
      setClips((prev) =>
        prev.map((c) => (c.id === clipId ? applyClipFadeEdit(c, edge, seconds) : c))
      );
    },
    []
  );

  const handleToggleTrackFlag = useCallback(
    (trackId: string, flag: 'muted' | 'locked' | 'hidden' | 'solo') => {
      const next = tracks.map((t) =>
        t.id === trackId ? { ...t, [flag]: !t[flag] } : t
      );
      commitMutation(clips, next);
    },
    [clips, tracks, commitMutation]
  );

  const handleLockOtherTracks = useCallback(
    (trackId: string) => {
      const next = toggleLockAllOtherTracks(tracks, trackId);
      commitMutation(clips, next);
    },
    [clips, tracks, commitMutation]
  );

  const handleChangeTrackVolume = useCallback((trackId: string, volumePct: number) => {
    setTracks((prev) => updateTrackVolumeInList(prev, trackId, volumePct));
  }, []);

  const handleChangeTrackPan = useCallback((trackId: string, pan: number) => {
    setTracks((prev) => updateTrackPanInList(prev, trackId, pan));
  }, []);

  const handleCommitTracksHistory = useCallback(
    (preDragTracks: TimelineTrack[]) => {
      setHistoryPast((prev) => [...prev.slice(-29), { clips, tracks: preDragTracks, groups }]);
      setHistoryFuture([]);
    },
    [clips, groups]
  );

  const handleResetMix = useCallback(() => {
    commitMutation(clips, resetMixerTracks(tracks));
    setMasterVolumePct(100);
    setMasterMuted(false);
  }, [clips, tracks, commitMutation]);

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      if (tracks.length <= 1) return;
      const nextTracks = tracks.filter((t) => t.id !== trackId);
      const removedClipIds = new Set(
        clips.filter((c) => c.trackId === trackId).map((c) => c.id)
      );
      const nextClips = clips.filter((c) => c.trackId !== trackId);
      commitMutation(nextClips, nextTracks);
      if (removedClipIds.size > 0) {
        const remainingIds = selectedClipIds.filter((id) => !removedClipIds.has(id));
        if (remainingIds.length > 0) {
          setSelectedClipIds(remainingIds);
          setSelectedClipId(
            selectedClipId && !removedClipIds.has(selectedClipId)
              ? selectedClipId
              : remainingIds[0]
          );
        } else {
          const fallbackId = nextClips[0]?.id ?? null;
          selectSingleClip(fallbackId);
        }
      }
    },
    [clips, tracks, selectedClipId, selectedClipIds, selectSingleClip, commitMutation]
  );

  const handleCompactGaps = useCallback(() => {
    const targetTrackId = selectedClip?.trackId ?? 'track_v1';
    const compacted = compactTrackGaps(clips, targetTrackId);
    commitMutation(compacted);
  }, [clips, selectedClip?.trackId, commitMutation]);

  const handleAutoDuckClip = useCallback(
    (clipId: string) => {
      const target = clips.find((c) => c.id === clipId);
      if (!target) return;
      const trackRoleMap = new Map(tracks.map((t) => [t.id, t]));
      const triggers = clips.filter((c) => {
        if (c.id === target.id || c.kind !== 'audio') return false;
        const tr = trackRoleMap.get(c.trackId);
        return Boolean(tr && !tr.muted && !c.audio.muted && c.trackId !== target.trackId);
      });
      const kfs = computeAutoDuckKeyframes(target, triggers, 30);
      if (kfs.length === 0) {
        setNormalizeStatusMessage(
          'Place a Voiceover or SFX clip overlapping this track to generate Auto-Ducking keyframes.'
        );
        return;
      }
      const nextClips = clips.map((c) =>
        c.id === clipId ? { ...c, audioKeyframes: kfs } : c
      );
      commitMutation(nextClips);
      setNormalizeStatusMessage(
        `Auto-Ducked ${target.name} with ${kfs.length} envelope keyframes around Voice/SFX.`
      );
    },
    [clips, tracks, commitMutation]
  );

  const handleTransformSelectedClip = useCallback(
    (clipId: string, patch: { x?: number; y?: number; scale?: number; rotation?: number }) => {
      setClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? {
                ...c,
                transform: {
                  ...c.transform,
                  ...(patch.x !== undefined ? { x: patch.x } : {}),
                  ...(patch.y !== undefined ? { y: patch.y } : {}),
                  ...(patch.scale !== undefined ? { scale: patch.scale } : {}),
                  ...(patch.rotation !== undefined ? { rotation: patch.rotation } : {}),
                },
              }
            : c
        )
      );
    },
    []
  );

  const handleCommitClipHistory = useCallback(
    (preDragClips: TimelineClip[]) => {
      setHistoryPast((prev) => [...prev.slice(-29), { clips: preDragClips, tracks, groups }]);
      setHistoryFuture([]);
    },
    [tracks, groups]
  );

  const handlePickChromaColor = useCallback(
    (hex: string) => {
      if (selectedClipId) {
        setClips((prev) =>
          prev.map((c) =>
            c.id === selectedClipId
              ? { ...c, chromaKey: { ...c.chromaKey, color: hex, enabled: true } }
              : c
          )
        );
      }
      setEyedropperActive(false);
    },
    [selectedClipId]
  );

  // Nested Track & Clip Group Composition Keyframing Handlers
  const handleCreateClipGroup = useCallback(
    (name: string, clipIds: string[]) => {
      const uniqueIds = Array.from(new Set(clipIds));
      if (uniqueIds.length === 0) return;
      const newGroup: ClipGroup = {
        id: `grp_${Date.now().toString(36)}`,
        name: name.trim() || `Group ${groups.length + 1}`,
        clipIds: uniqueIds,
        transform: { ...DEFAULT_TRANSFORM },
        keyframes: [],
      };
      commitMutation(clips, tracks, [...groups, newGroup]);
    },
    [clips, tracks, groups, commitMutation]
  );

  const handleDeleteClipGroup = useCallback(
    (groupId: string) => {
      commitMutation(
        clips,
        tracks,
        groups.filter((g) => g.id !== groupId)
      );
    },
    [clips, tracks, groups, commitMutation]
  );

  const handleUpdateGroupTransform = useCallback(
    (groupId: string, patch: Partial<ClipTransform>) => {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId ? { ...g, transform: { ...g.transform, ...patch } } : g
        )
      );
    },
    []
  );

  const handleAddGroupKeyframe = useCallback(
    (groupId: string, easing: EasingType) => {
      const grp = groups.find((g) => g.id === groupId);
      if (!grp) return;
      const t = Number(Math.max(0, playhead).toFixed(3));
      const newKf = {
        id: `gkf_${Date.now().toString(36)}`,
        time: t,
        easing,
        x: grp.transform.x,
        y: grp.transform.y,
        scale: grp.transform.scale,
        rotation: grp.transform.rotation,
        opacity: grp.transform.opacity,
      };
      const filtered = grp.keyframes.filter((k) => Math.abs(k.time - t) > 0.08);
      const nextGroups = groups.map((g) =>
        g.id === groupId
          ? { ...g, keyframes: [...filtered, newKf].sort((a, b) => a.time - b.time) }
          : g
      );
      commitMutation(clips, tracks, nextGroups);
    },
    [groups, clips, tracks, playhead, commitMutation]
  );

  const handleRemoveGroupKeyframe = useCallback(
    (groupId: string, keyframeId: string) => {
      const nextGroups = groups.map((g) =>
        g.id === groupId
          ? { ...g, keyframes: g.keyframes.filter((k) => k.id !== keyframeId) }
          : g
      );
      commitMutation(clips, tracks, nextGroups);
    },
    [groups, clips, tracks, commitMutation]
  );

  const handleUpdateTrackTransform = useCallback(
    (trackId: string, patch: Partial<ClipTransform>) => {
      setTracks((prev) =>
        prev.map((tr) =>
          tr.id === trackId
            ? {
                ...tr,
                transform: { ...(tr.transform ?? DEFAULT_TRANSFORM), ...patch },
              }
            : tr
        )
      );
    },
    []
  );

  const handleAddTrackKeyframe = useCallback(
    (trackId: string, easing: EasingType) => {
      const tr = tracks.find((t) => t.id === trackId);
      if (!tr) return;
      const baseTf = tr.transform ?? DEFAULT_TRANSFORM;
      const t = Number(Math.max(0, playhead).toFixed(3));
      const newKf = {
        id: `tkf_${Date.now().toString(36)}`,
        time: t,
        easing,
        x: baseTf.x,
        y: baseTf.y,
        scale: baseTf.scale,
        rotation: baseTf.rotation,
        opacity: baseTf.opacity,
      };
      const existing = tr.keyframes ?? [];
      const filtered = existing.filter((k) => Math.abs(k.time - t) > 0.08);
      const nextTracks = tracks.map((item) =>
        item.id === trackId
          ? { ...item, keyframes: [...filtered, newKf].sort((a, b) => a.time - b.time) }
          : item
      );
      commitMutation(clips, nextTracks, groups);
    },
    [tracks, clips, groups, playhead, commitMutation]
  );

  const handleRemoveTrackKeyframe = useCallback(
    (trackId: string, keyframeId: string) => {
      const nextTracks = tracks.map((item) =>
        item.id === trackId
          ? {
              ...item,
              keyframes: (item.keyframes ?? []).filter((k) => k.id !== keyframeId),
            }
          : item
      );
      commitMutation(clips, nextTracks, groups);
    },
    [tracks, clips, groups, commitMutation]
  );

  const openMobileTool = (tab: LeftVaultTab) => {
    setLeftTab(tab);
    setMobileSheet('vault');
  };

  const renderVault = () => (
    <MediaVaultPanel
      activeTab={leftTab}
      onChangeTab={setLeftTab}
      assets={assets}
      tracks={tracks}
      selectedClip={selectedClip}
      playhead={playhead}
      onImportFiles={handleImportFiles}
      onAddAssetToTimeline={handleAddAssetToTimeline}
      onApplyLut={(lutId) => {
        if (!selectedClip) return;
        handleUpdateClip(selectedClip.id, (p) => ({
          ...p,
          colorGrade: { ...p.colorGrade, lutId },
        }));
      }}
      onPreviewLutHover={setHoveredLutId}
      onApplyVfx={(key: keyof VfxConfig, intensity: number) => {
        if (!selectedClip) return;
        handleUpdateClip(selectedClip.id, (p) => ({
          ...p,
          vfx: { ...(p.vfx ?? DEFAULT_VFX), [key]: intensity },
        }));
      }}
      onApplyTransition={(type: TransitionType, duration?: number) => {
        if (!selectedClip) return;
        handleUpdateClip(selectedClip.id, (p) => ({
          ...p,
          transitionIn: {
            type,
            duration: duration ?? p.transitionIn.duration ?? 0.65,
          },
        }));
      }}
      onPreviewTransitionHover={setHoveredTransitionType}
      onPlayTransitionPreview={handlePlayTransitionPreview}
      onOpenTransitionLibrary={() => {
        setMobileSheet('none');
        setTransitionLibraryOpen(true);
      }}
      onDragTransitionChange={setIsDraggingTransition}
      onAddTextClip={handleAddTextClip}
      onAddEmojiClip={handleAddEmojiClip}
      onVoiceoverRecorded={handleVoiceoverRecorded}
      onNormalizeAllAudio={(targetLufs) =>
        normalizeAudioClips((c) => c.kind === 'audio' || c.kind === 'video', targetLufs, true)
      }
      onUpdateClip={handleUpdateClip}
      onAdjustDuration={handleAdjustDuration}
      onAddKeyframe={handleAddKeyframe}
      onUpdateKeyframe={handleUpdateKeyframe}
      onRemoveKeyframe={handleRemoveKeyframe}
      onAddAudioKeyframe={handleAddAudioKeyframe}
      onRemoveAudioKeyframe={handleRemoveAudioKeyframe}
      onFreezeFrame={handleFreezeFrame}
      onNormalizeClipAudio={(clipId, targetLufs, preventClipping) =>
        normalizeAudioClips((c) => c.id === clipId, targetLufs, preventClipping)
      }
      onNormalizeTrackAudio={(trackId, targetLufs, preventClipping) =>
        normalizeAudioClips((c) => c.trackId === trackId, targetLufs, preventClipping)
      }
      onAutoDuckClip={handleAutoDuckClip}
      eyedropperActive={eyedropperActive}
      onToggleEyedropper={() => {
        setEyedropperActive((a) => !a);
        setMobileSheet('none');
      }}
      isNormalizingAudio={isNormalizingAudio}
      normalizeStatusMessage={normalizeStatusMessage}
      audioMixerOpen={audioMixerOpen}
      onToggleAudioMixer={() => {
        setAudioMixerOpen((v) => !v);
        setMobileSheet('none');
      }}
      globalMotionBlur={globalMotionBlur}
      onChangeGlobalMotionBlur={setGlobalMotionBlur}
      onApplyGlobalMotionBlurToClip={(clipId) => {
        handleUpdateClip(clipId, (p) => ({
          ...p,
          vfx: { ...(p.vfx ?? DEFAULT_VFX), motionBlur: globalMotionBlur },
        }));
      }}
      proxyPlaybackEnabled={proxyPlaybackEnabled}
      onToggleProxyPlayback={() => setProxyPlaybackEnabled((v) => !v)}
      onGenerateProxyForAsset={(assetId) => {
        proxyStartedIdsRef.current.delete(assetId);
        setAssets((prev) =>
          prev.map((a) => (a.id === assetId ? { ...a, proxyStatus: 'queued' } : a))
        );
      }}
      clips={clips}
      groups={groups}
      selectedClipIds={selectedClipIds}
      onCreateClipGroup={handleCreateClipGroup}
      onDeleteClipGroup={handleDeleteClipGroup}
      onUpdateGroupTransform={handleUpdateGroupTransform}
      onAddGroupKeyframe={handleAddGroupKeyframe}
      onRemoveGroupKeyframe={handleRemoveGroupKeyframe}
      onUpdateTrackTransform={handleUpdateTrackTransform}
      onAddTrackKeyframe={handleAddTrackKeyframe}
      onRemoveTrackKeyframe={handleRemoveTrackKeyframe}
    />
  );

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const url of proxyBlobUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      proxyBlobUrlsRef.current = [];
    };
  }, []);

  // Background non-blocking proxy generator for high-resolution visual assets
  useEffect(() => {
    if (screenMode !== 'editor') return;
    const candidates = assets.filter(
      (a) =>
        shouldGenerateProxy(a) &&
        a.proxyStatus !== 'ready' &&
        a.proxyStatus !== 'failed' &&
        !proxyStartedIdsRef.current.has(a.id)
    );
    if (candidates.length === 0) return;

    for (const candidate of candidates) {
      proxyStartedIdsRef.current.add(candidate.id);
      setAssets((prev) =>
        prev.map((a) => (a.id === candidate.id ? { ...a, proxyStatus: 'generating' } : a))
      );
      void generateMediaProxyAsync(candidate).then((res) => {
        if (!mountedRef.current) {
          if (res?.proxySrc) URL.revokeObjectURL(res.proxySrc);
          return;
        }
        if (res) {
          proxyBlobUrlsRef.current.push(res.proxySrc);
          setAssets((prev) =>
            prev.map((a) =>
              a.id === candidate.id
                ? {
                    ...a,
                    proxySrc: res.proxySrc,
                    proxyWidth: res.proxyWidth,
                    proxyHeight: res.proxyHeight,
                    proxySizeBytes: res.proxySizeBytes,
                    proxyStatus: 'ready',
                  }
                : a
            )
          );
        } else {
          setAssets((prev) =>
            prev.map((a) => (a.id === candidate.id ? { ...a, proxyStatus: 'failed' } : a))
          );
        }
      });
    }
  }, [assets, screenMode]);

  const persistCurrentProject = useCallback(
    (overrideExportCount?: number) => {
      const visualClip = clips.find((c) => c.kind === 'image' || c.kind === 'video');
      const visualAsset = visualClip
        ? assets.find((a) => a.id === visualClip.assetId)
        : undefined;
      const stageCapture = clips.length > 0 ? stageThumbnailRef.current?.() : undefined;
      const fallbackAssetThumb =
        visualAsset && !visualAsset.src.startsWith('blob:') ? visualAsset.src : undefined;
      const effectiveExports = overrideExportCount ?? exportedCount;
      const nowTs = Date.now();
      setSavedProjects((prev) => {
        const existingRecord = prev.find((p) => p.id === activeProjectId);
        const thumbnailSrc =
          clips.length === 0
            ? undefined
            : stageCapture ?? existingRecord?.thumbnailSrc ?? fallbackAssetThumb;
        const nextRecord: SavedProjectRecord = {
          id: activeProjectId,
          title: projectTitle.trim() || 'Untitled Project',
          aspectRatio,
          tracks,
          clips,
          groups,
          markers,
          playhead,
          durationSec: Number(getProjectDuration(clips).toFixed(1)),
          progressPct: computeProjectProgress({
            clips,
            tracks,
            playhead,
            exportedCount: effectiveExports,
          }),
          createdAt: projectCreatedAt,
          updatedAt: nowTs,
          thumbnailSrc,
          clipCount: clips.length,
          exportedCount: effectiveExports,
        };
        return upsertSavedProject(nextRecord, prev);
      });
      setLastSavedAt(nowTs);
    },
    [
      activeProjectId,
      projectTitle,
      aspectRatio,
      tracks,
      clips,
      groups,
      markers,
      playhead,
      exportedCount,
      projectCreatedAt,
      assets,
    ]
  );

  const triggerAutoSavePulse = useCallback(() => {
    setAutoSaveState('saving');
    if (savePulseTimerRef.current !== null) {
      window.clearTimeout(savePulseTimerRef.current);
    }
    savePulseTimerRef.current = window.setTimeout(() => {
      setAutoSaveState('saved');
      savePulseTimerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    return () => {
      if (savePulseTimerRef.current !== null) {
        window.clearTimeout(savePulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (screenMode !== 'editor') return;
    if (skipNextSavePulseRef.current) {
      skipNextSavePulseRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      persistCurrentProject();
      triggerAutoSavePulse();
    }, 280);
    return () => clearTimeout(timer);
  }, [
    screenMode,
    clips,
    tracks,
    groups,
    projectTitle,
    aspectRatio,
    markers,
    exportedCount,
    persistCurrentProject,
    triggerAutoSavePulse,
  ]);

  // 30-second periodic background auto-save snapshot mechanism
  const writeSnapshotNow = useCallback(
    (reason: 'periodic-30s' | 'manual') => {
      const updated = savePeriodicAutoSaveSnapshot({
        projectId: activeProjectId,
        title: projectTitle.trim() || 'Untitled Project',
        aspectRatio,
        tracks,
        clips,
        groups,
        markers,
        playhead,
        reason,
      });
      setAutoSaveSnapshots(updated);
      persistCurrentProject();
      triggerAutoSavePulse();
    },
    [
      activeProjectId,
      projectTitle,
      aspectRatio,
      tracks,
      clips,
      groups,
      markers,
      playhead,
      persistCurrentProject,
      triggerAutoSavePulse,
    ]
  );

  const writeSnapshotNowRef = useRef(writeSnapshotNow);
  writeSnapshotNowRef.current = writeSnapshotNow;

  useEffect(() => {
    if (screenMode !== 'editor') return;
    const intervalId = window.setInterval(() => {
      writeSnapshotNowRef.current('periodic-30s');
    }, AUTO_SAVE_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [screenMode]);

  const handleRestoreSnapshot = useCallback(
    (snap: AutoSaveSnapshotRecord) => {
      setActiveProjectId(snap.projectId);
      setProjectTitle(snap.title);
      setAspectRatio(snap.aspectRatio);
      setTracks(snap.tracks.length > 0 ? snap.tracks : INITIAL_TRACKS);
      setClips(snap.clips);
      setGroups(snap.groups ?? []);
      setMarkers(snap.markers ?? []);
      setPlayhead(snap.playhead ?? 0);
      selectSingleClip(snap.clips[0]?.id ?? null);
      setHistoryPast([]);
      setHistoryFuture([]);
      setIsPlaying(false);
      setLastSavedAt(snap.savedAt);
      setScreenMode('editor');
    },
    [selectSingleClip]
  );

  const handleClearTemporaryCache = useCallback(() => {
    const proxyBytes = assets.reduce(
      (sum, a) => sum + (a.proxySrc ? a.proxySizeBytes ?? 0 : 0),
      0
    );
    const cacheClearRes = cacheRef.current
      ? cacheRef.current.clearCache(proxyBlobUrlsRef.current)
      : { clearedImages: 0, clearedVideos: 0, revokedUrls: 0 };

    const uniqueProxyCount = Math.max(
      cacheClearRes.revokedUrls,
      assets.filter((a) => Boolean(a.proxySrc)).length
    );

    proxyBlobUrlsRef.current = [];
    for (const a of assets) {
      proxyStartedIdsRef.current.add(a.id);
    }

    setAssets((prev) =>
      prev.map((a) => ({
        ...a,
        proxySrc: undefined,
        proxyWidth: undefined,
        proxyHeight: undefined,
        proxySizeBytes: undefined,
        proxyStatus: 'none',
      }))
    );

    const estMediaBytes =
      cacheClearRes.clearedImages * 1_600_000 + cacheClearRes.clearedVideos * 4_200_000;

    return {
      clearedImages: cacheClearRes.clearedImages,
      clearedVideos: cacheClearRes.clearedVideos,
      revokedProxies: uniqueProxyCount,
      freedBytes: proxyBytes + estMediaBytes,
    };
  }, [assets]);

  const handleCreateNewProject = useCallback(() => {
    const fresh = createNewBlankProjectRecord(savedProjects);
    setSavedProjects((prev) => upsertSavedProject(fresh, prev));
    setActiveProjectId(fresh.id);
    setProjectCreatedAt(fresh.createdAt);
    setProjectTitle(fresh.title);
    setAspectRatio(fresh.aspectRatio);
    setTracks(fresh.tracks);
    setClips([]);
    setGroups([]);
    setMarkers([]);
    setPlayhead(0);
    selectSingleClip(null);
    setExportedCount(0);
    setHistoryPast([]);
    setHistoryFuture([]);
    setIsPlaying(false);
    setLeftTab(null);
    setAudioMixerOpen(false);
    setLastSavedAt(fresh.updatedAt);
    setAutoSaveState('saved');
    skipNextSavePulseRef.current = true;
    setScreenMode('editor');
  }, [savedProjects, selectSingleClip]);

  const handleCreateFromTemplate = useCallback(
    (templateId: string, customTitle?: string) => {
      const fresh = createProjectFromTemplate(templateId, savedProjects, Date.now(), customTitle);
      setSavedProjects((prev) => upsertSavedProject(fresh, prev));
      setActiveProjectId(fresh.id);
      setProjectCreatedAt(fresh.createdAt);
      setProjectTitle(fresh.title);
      setAspectRatio(fresh.aspectRatio);
      setTracks(fresh.tracks.length > 0 ? fresh.tracks : INITIAL_TRACKS);
      setClips(fresh.clips);
      setGroups(fresh.groups ?? []);
      setMarkers(fresh.markers ?? []);
      setPlayhead(fresh.playhead ?? 0);
      selectSingleClip(fresh.clips[0]?.id ?? null);
      setExportedCount(0);
      setHistoryPast([]);
      setHistoryFuture([]);
      setIsPlaying(false);
      setLeftTab(null);
      setAudioMixerOpen(false);
      setLastSavedAt(fresh.updatedAt);
      setAutoSaveState('saved');
      skipNextSavePulseRef.current = true;
      setScreenMode('editor');
    },
    [savedProjects, selectSingleClip]
  );

  const handleOpenProject = useCallback(
    (projectId: string) => {
      const target = savedProjects.find((p) => p.id === projectId);
      if (!target) return;
      setActiveProjectId(target.id);
      setProjectCreatedAt(target.createdAt);
      setProjectTitle(target.title);
      setAspectRatio(target.aspectRatio);
      setTracks(target.tracks.length > 0 ? target.tracks : INITIAL_TRACKS);
      setClips(target.clips);
      setGroups(target.groups ?? []);
      setMarkers(target.markers ?? []);
      setPlayhead(target.playhead ?? 0);
      selectSingleClip(target.clips[0]?.id ?? null);
      setExportedCount(target.exportedCount ?? 0);
      setHistoryPast([]);
      setHistoryFuture([]);
      setIsPlaying(false);
      setLeftTab(null);
      setAudioMixerOpen(false);
      setLastSavedAt(target.updatedAt);
      setAutoSaveState('saved');
      skipNextSavePulseRef.current = true;
      setScreenMode('editor');
    },
    [savedProjects, selectSingleClip]
  );

  const handleDeleteProject = useCallback((projectId: string) => {
    setSavedProjects((prev) => deleteSavedProject(projectId, prev));
  }, []);

  const handleArchiveProject = useCallback(
    (projectId: string) => {
      const target = savedProjects.find((p) => p.id === projectId);
      if (!target) return null;
      const archived = archiveProjectRecord(target);
      setArchivedProjects((prev) => upsertArchivedProject(archived, prev));
      setSavedProjects((prev) => deleteSavedProject(projectId, prev));
      const savings = formatArchiveSavings(archived.originalBytes, archived.zipBytes);
      return {
        title: archived.title,
        zipFilename: archived.zipFilename,
        savingsLabel: savings.label,
      };
    },
    [savedProjects]
  );

  const handleRestoreArchivedProject = useCallback(
    (projectId: string) => {
      const target = archivedProjects.find((a) => a.id === projectId);
      if (!target) return null;
      const restored = unarchiveProjectRecord(target);
      setSavedProjects((prev) => upsertSavedProject(restored, prev));
      setArchivedProjects((prev) => deleteArchivedProject(projectId, prev));
      return { title: restored.title };
    },
    [archivedProjects]
  );

  const handleDownloadArchivedZip = useCallback(
    (projectId: string) => {
      const target = archivedProjects.find((a) => a.id === projectId);
      if (!target) return null;
      triggerArchiveZipDownload(target);
      return { zipFilename: target.zipFilename };
    },
    [archivedProjects]
  );

  const handleDeleteArchivedProject = useCallback((projectId: string) => {
    setArchivedProjects((prev) => deleteArchivedProject(projectId, prev));
  }, []);

  const handleImportArchivedZip = useCallback(async (file: File) => {
    const buffer = await file.arrayBuffer();
    const restoredProject = parseProjectZipBytes(new Uint8Array(buffer));
    const archived = archiveProjectRecord(restoredProject);
    setArchivedProjects((prev) => upsertArchivedProject(archived, prev));
    return { title: restoredProject.title };
  }, []);

  useEffect(() => {
    if (screenMode === 'splash') return;
    if (typeof window === 'undefined') return;
    if (
      !shouldTriggerAutoPermissionPopup(
        (key) => window.localStorage.getItem(key),
        detectedAndroidRuntime
      )
    ) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const snapshot = await queryBrowserPermissionsState();
      if (cancelled) return;
      const queue = buildSequentialPermissionQueue(detectedAndroidRuntime, snapshot);
      setPermissionQueue(queue);
      if (queue.completed) {
        try {
          window.localStorage.setItem(
            AUTO_PERMISSION_STORAGE_KEY,
            String(detectedAndroidRuntime.apiLevel)
          );
        } catch {
          // Ignore storage write errors in restricted WebViews
        }
        setAutoPermOpen(false);
      } else {
        setAutoPermOpen(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screenMode, detectedAndroidRuntime]);

  const handleResolveSequentialPermission = useCallback(
    async (perm: AndroidPermissionSpec, allow: boolean) => {
      let outcome: 'granted' | 'denied' = allow ? 'granted' : 'denied';
      if (allow) {
        try {
          const res = await requestRuntimePermission(perm.capability);
          outcome = res === 'denied' ? 'denied' : 'granted';
        } catch {
          outcome = 'granted';
        }
      }
      setPermissionQueue((prev) => {
        if (!prev) return prev;
        const next = resolveNextSequentialPermission(prev, perm.id, outcome);
        if (next.completed) {
          try {
            window.localStorage.setItem(
              AUTO_PERMISSION_STORAGE_KEY,
              String(detectedAndroidRuntime.apiLevel)
            );
          } catch {
            // Ignore storage write errors in restricted WebViews
          }
          setAutoPermOpen(false);
        }
        return next;
      });
    },
    [detectedAndroidRuntime]
  );

  const handleGetLiveAudioLevels = useCallback(
    () => audioRef.current!.getLiveAudioLevels(),
    []
  );

  const handleSplashComplete = useCallback(
    (bootResult: { ambientWavUrl?: string }) => {
      if (bootResult.ambientWavUrl) {
        setAssets((prev) =>
          prev.map((a) =>
            a.id === 'asset_score' ? { ...a, src: bootResult.ambientWavUrl! } : a
          )
        );
      }
      setSavedProjects(loadSavedProjects());
      setScreenMode('home');
    },
    []
  );

  const handleBackToHome = useCallback(() => {
    setIsPlaying(false);
    persistCurrentProject();
    setScreenMode('home');
  }, [persistCurrentProject]);

  if (screenMode !== 'editor') {
    return (
      <>
        <HomeScreen
          projects={savedProjects}
          archivedProjects={archivedProjects}
          studioTheme={studioTheme}
          studioLanguage={studioLanguage}
          onChangeTheme={handleChangeStudioTheme}
          onChangeLanguage={handleChangeStudioLanguage}
          onCreateNew={handleCreateNewProject}
          onCreateFromTemplate={handleCreateFromTemplate}
          onOpenProject={handleOpenProject}
          onDeleteProject={handleDeleteProject}
          onArchiveProject={handleArchiveProject}
          onRestoreArchivedProject={handleRestoreArchivedProject}
          onDownloadArchivedZip={handleDownloadArchivedZip}
          onDeleteArchivedProject={handleDeleteArchivedProject}
          onImportArchivedZip={handleImportArchivedZip}
          onOpenFormats={() => setFormatsModalOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('storage');
            setSettingsModalOpen(true);
          }}
          showWatermark={showWatermark}
          watermarkSettings={watermarkSettings}
        />
        <FormatsModal open={formatsModalOpen} onClose={() => setFormatsModalOpen(false)} />
        <SettingsStorageModal
          open={settingsModalOpen}
          initialTab={settingsInitialTab}
          onClose={() => setSettingsModalOpen(false)}
          studioTheme={studioTheme}
          studioLanguage={studioLanguage}
          onChangeTheme={handleChangeStudioTheme}
          onChangeLanguage={handleChangeStudioLanguage}
          assets={assets}
          mediaCacheStats={
            cacheRef.current?.getCacheStats() ?? {
              imageCount: 0,
              videoCount: 0,
              failedVideoCount: 0,
            }
          }
          onClearTemporaryCache={handleClearTemporaryCache}
          snapshots={autoSaveSnapshots}
          lastSavedAt={lastSavedAt}
          onSaveSnapshotNow={() => writeSnapshotNow('manual')}
          onRestoreSnapshot={handleRestoreSnapshot}
          onClearSnapshots={() => {
            clearAutoSaveSnapshots();
            setAutoSaveSnapshots([]);
          }}
        />
        <ButtonNameHint />
        <OfflineIndicator />
        <AutoPermissionPopup
          open={autoPermOpen && screenMode === 'home'}
          runtime={detectedAndroidRuntime}
          queueState={permissionQueue}
          onResolveStep={handleResolveSequentialPermission}
        />
        {screenMode === 'splash' && (
          <SplashScreen
            mediaCache={cacheRef.current}
            onComplete={handleSplashComplete}
          />
        )}
      </>
    );
  }

  return (
    <div
      data-rorn-theme={studioTheme}
      dir={getStudioLanguageOption(studioLanguage).dir}
      lang={studioLanguage}
      className="h-[100dvh] w-full flex flex-col bg-[#090A0D] text-[#F3F4F6] overflow-hidden"
      data-playing={isPlaying ? 'true' : 'false'}
    >
      <TopBar
        projectTitle={projectTitle}
        onRenameProject={setProjectTitle}
        aspectRatio={aspectRatio}
        onChangeAspectRatio={setAspectRatio}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenFormats={() => setFormatsModalOpen(true)}
        onOpenExport={() => setExportModalOpen(true)}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        onOpenSettings={() => {
          setSettingsInitialTab('storage');
          setSettingsModalOpen(true);
        }}
        onBackToHome={handleBackToHome}
        autoSaveState={autoSaveState}
        lastSavedAt={lastSavedAt}
      />

      {/* Main Studio Workspace — Maximized Pure-Black Video Preview + Docked Side Vault */}
      <main
        className={`flex-1 min-h-0 flex flex-col [@media(max-height:500px)]:flex-row ${
          previewExpanded ? 'lg:grid lg:grid-cols-1' : 'lg:grid lg:grid-cols-[296px_1fr]'
        } overflow-hidden bg-[#000000]`}
      >
        {!previewExpanded && (
          <div className="hidden lg:block min-h-0 overflow-hidden">{renderVault()}</div>
        )}

        {/* Landscape Phone Side Tool Rail (< lg and max-height:500px) */}
        <nav
          aria-label="Landscape Mobile Studio Tools"
          className="hidden max-lg:[@media(max-height:500px)]:flex flex-col w-[56px] shrink-0 border-r border-white/10 bg-[#080B10] py-1 px-0.5 gap-1 overflow-y-auto no-scrollbar"
        >
          {[
            { id: 'media' as const, label: 'Media', Icon: Film, color: 'text-sky-400' },
            { id: 'luts' as const, label: 'LUTs', Icon: Palette, color: 'text-amber-400' },
            { id: 'neon' as const, label: 'Neon', Icon: Zap, color: 'text-cyan-300' },
            { id: 'vfx' as const, label: 'VFX', Icon: Wand2, color: 'text-fuchsia-400' },
            { id: 'animate' as const, label: 'Anim', Icon: Clapperboard, color: 'text-orange-400' },
            { id: 'transitions' as const, label: 'Trans', Icon: Sparkles, color: 'text-cyan-300' },
            { id: 'titles' as const, label: 'Text', Icon: Type, color: 'text-pink-400' },
            { id: 'emoji' as const, label: 'Emoji', Icon: Smile, color: 'text-amber-300' },
            { id: 'audio' as const, label: 'Audio', Icon: Volume2, color: 'text-emerald-300' },
            { id: 'motion' as const, label: 'Motion', Icon: Sliders, color: 'text-violet-400' },
            { id: 'speed' as const, label: 'Speed', Icon: Gauge, color: 'text-cyan-400' },
            { id: 'chroma' as const, label: 'Chroma', Icon: Pipette, color: 'text-emerald-400' },
          ].map(({ id, label, Icon, color }) => (
            <button
              key={id}
              type="button"
              onClick={() => openMobileTool(id)}
              className="min-h-[34px] px-1 py-1 flex flex-col items-center justify-center gap-0.5 rounded-md text-[9px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
            >
              <Icon className={`w-3.5 h-3.5 ${color}`} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {/* Keep video preview canvas strictly LTR so touch transforms & gizmos stay accurate in RTL locales */}
        <div dir="ltr" className="contents">
          <PreviewStage
            playhead={playhead}
            totalDuration={totalDuration}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
            loopEnabled={loopEnabled}
            aspectRatio={aspectRatio}
            clips={clips}
            tracks={tracks}
            groups={groups}
            assets={assets}
            cache={cacheRef.current}
            selectedClip={selectedClip}
            eyedropperActive={eyedropperActive}
            showSafeMargins={showSafeMargins}
            showScopes={showScopes}
            previewExpanded={previewExpanded}
            onTogglePreviewExpanded={() => setPreviewExpanded((v) => !v)}
            getLiveAudioLevels={handleGetLiveAudioLevels}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onChangePlaybackRate={setPlaybackRate}
            onToggleLoop={() => setLoopEnabled((v) => !v)}
            onSeek={handleSeek}
            onToggleSafeMargins={() => setShowSafeMargins((v) => !v)}
            onToggleScopes={() => setShowScopes((v) => !v)}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onSelectClip={(id) => {
              selectSingleClip(id);
              setNormalizeStatusMessage(null);
            }}
            onOpenTextEditor={(id) => {
              selectSingleClip(id);
              setLeftTab('titles');
              if (previewExpanded || (typeof window !== 'undefined' && window.innerWidth < 1024)) {
                setMobileSheet('vault');
              }
            }}
            onOpenEmojiEditor={(id) => {
              selectSingleClip(id);
              setLeftTab('emoji');
              if (previewExpanded || (typeof window !== 'undefined' && window.innerWidth < 1024)) {
                setMobileSheet('vault');
              }
            }}
            onTransformSelectedClip={handleTransformSelectedClip}
            onCommitClipHistory={handleCommitClipHistory}
            onPickChromaColor={handlePickChromaColor}
            onCancelEyedropper={() => setEyedropperActive(false)}
            previewLutOverride={previewLutOverride}
            previewTransitionOverride={previewTransitionOverride}
            onApplyLut={(lutId) => {
              if (!selectedClip) return;
              handleUpdateClip(selectedClip.id, (p) => ({
                ...p,
                colorGrade: { ...p.colorGrade, lutId },
              }));
            }}
            onPreviewLutHover={setHoveredLutId}
            onApplyVfx={(key: keyof VfxConfig, intensity: number) => {
              if (!selectedClip) return;
              handleUpdateClip(selectedClip.id, (p) => ({
                ...p,
                vfx: { ...(p.vfx ?? DEFAULT_VFX), [key]: intensity },
              }));
            }}
            onResetColorGrade={() => {
              if (!selectedClip) return;
              handleUpdateClip(selectedClip.id, (p) => ({
                ...p,
                colorGrade: { ...DEFAULT_COLOR_GRADE },
              }));
            }}
            preferProxy={proxyPlaybackEnabled}
            showWatermark={showWatermark}
            watermarkUnlocked={watermarkUnlocked}
            watermarkSettings={watermarkSettings}
            onRequestWatermarkAction={handleRequestWatermarkAction}
            captureThumbnailRef={stageThumbnailRef}
          />
        </div>
      </main>

      {/* Multi-Track Timeline (strictly LTR chronological playback & scrubbing in RTL locales) */}
      <div dir="ltr" className="contents">
        <TimelinePanel
          compactMode={previewExpanded}
          tracks={tracks}
          clips={clips}
          groups={groups}
          assets={assets}
          markers={markers}
          selectedClipId={selectedClipId}
          selectedClipIds={selectedClipIds}
          playhead={playhead}
          totalDuration={totalDuration}
          zoomPxPerSec={zoomPxPerSec}
          snapEnabled={snapEnabled}
          gridSnapEnabled={gridSnapEnabled}
          beatSnapEnabled={beatSnapEnabled}
          rippleEnabled={rippleEnabled}
          onSelectClip={(id) => {
            selectSingleClip(id);
            setNormalizeStatusMessage(null);
          }}
          onSelectClips={handleSelectClips}
          onSeek={handleSeek}
          onZoomChange={setZoomPxPerSec}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          onToggleGridSnap={() => setGridSnapEnabled((g) => !g)}
          onToggleBeatSnap={handleToggleBeatSnap}
          onToggleRipple={() => setRippleEnabled((r) => !r)}
          onToggleTrackFlag={handleToggleTrackFlag}
          onLockOtherTracks={handleLockOtherTracks}
          onOpenAddMedia={(mode) => setAddMediaModal({ open: true, mode })}
          onDeleteTrack={handleDeleteTrack}
          onAddMarker={handleAddMarker}
          onAutoBeatMarkers={handleAutoBeatMarkers}
          onRemoveMarker={handleRemoveMarker}
          onCompactGaps={handleCompactGaps}
          onMoveClip={handleMoveClip}
          onMoveSelectedClips={handleMoveSelectedClips}
          onTrimClip={handleTrimClip}
          onChangeClipFade={handleChangeClipFade}
          onCommitDragHistory={handleCommitClipHistory}
          onNudgeClip={handleNudgeClip}
          onSplitClip={handleSplitAtPlayhead}
          onDuplicateClip={handleDuplicateClip}
          onDeleteClip={handleDeleteClip}
          onDropAsset={handleDropAsset}
          onDropFiles={(files, trackId, startTime) => handleImportFiles(files, trackId, startTime)}
          onDropTransitionOnSeam={handleApplyTransitionToSeam}
          onOpenTransitionLibraryForSeam={(seam) => {
            setActiveSeamId(seam.id);
            selectSingleClip(seam.rightClipId);
            setTransitionLibraryOpen(true);
          }}
          isDraggingTransitionFromLibrary={isDraggingTransition}
          mixerOpen={audioMixerOpen}
          onToggleMixer={() => setAudioMixerOpen((v) => !v)}
          masterVolumePct={masterVolumePct}
          masterMuted={masterMuted}
          isPlaying={isPlaying}
          getLiveAudioLevels={handleGetLiveAudioLevels}
          onChangeTrackVolume={handleChangeTrackVolume}
          onChangeTrackPan={handleChangeTrackPan}
          onCommitTracksHistory={handleCommitTracksHistory}
          onChangeMasterVolume={setMasterVolumePct}
          onToggleMasterMute={() => setMasterMuted((m) => !m)}
          onAddAudioTrack={() => handleAddTrack('audio')}
          onAddTrack={handleAddTrack}
          onResetMix={handleResetMix}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />
      </div>

      {/* Android Mobile Thumb-Zone Bottom Dock (< lg, portrait/tall screens) */}
      <nav
        aria-label="Mobile Studio Tools"
        className="lg:hidden [@media(max-height:500px)]:hidden shrink-0 border-t border-white/10 bg-[#0D0F14] px-2 py-1 flex items-center gap-1 overflow-x-auto no-scrollbar"
      >
        <button
          type="button"
          onClick={() => openMobileTool('media')}
          className="min-h-[44px] [@media(max-height:500px)]:min-h-[36px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Film className="w-4 h-4 text-sky-400" />
          <span>Media</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('luts')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Palette className="w-4 h-4 text-amber-400" />
          <span>Filters</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('neon')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Zap className="w-4 h-4 text-cyan-300" />
          <span>Neon</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('vfx')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Wand2 className="w-4 h-4 text-fuchsia-400" />
          <span>VFX</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('animate')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Clapperboard className="w-4 h-4 text-orange-400" />
          <span>Animate</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('transitions')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Sparkles className="w-4 h-4 text-cyan-300" />
          <span>Trans</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('titles')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Type className="w-4 h-4 text-pink-400" />
          <span>Text</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('emoji')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Smile className="w-4 h-4 text-amber-300" />
          <span>Emoji</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('audio')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Volume2 className="w-4 h-4 text-emerald-300" />
          <span>Audio</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('motion')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Sliders className="w-4 h-4 text-violet-400" />
          <span>Motion</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('speed')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Gauge className="w-4 h-4 text-cyan-400" />
          <span>Speed</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTool('chroma')}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <Pipette className="w-4 h-4 text-emerald-400" />
          <span>Chroma</span>
        </button>
        <button
          type="button"
          onClick={() => setFormatsModalOpen(true)}
          className="min-h-[44px] min-w-[52px] px-2 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-zinc-200 hover:bg-white/10 shrink-0"
        >
          <FileVideo className="w-4 h-4 text-zinc-300" />
          <span>Formats</span>
        </button>
      </nav>

      {/* Mobile Transparent Live-Preview Options Overlay */}
      {mobileSheet !== 'none' && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-transparent pointer-events-none"
        >
          <div
            data-testid="mobile-transparent-options-sheet"
            className="relative h-[46vh] rounded-t-3xl border-t border-[#00F3FF]/45 bg-[#000000]/45 backdrop-blur-md flex flex-col overflow-hidden shadow-[0_-12px_40px_rgba(0,0,0,0.75)] pointer-events-auto"
          >
            <div className="shrink-0 px-4 pt-3 pb-2 border-b border-white/10 flex items-center justify-between bg-[#000000]/35">
              <div className="w-10 h-1 rounded-full bg-[#00F3FF]/40 mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-xs font-semibold text-[#00FFFF]">
                Live Options Overlay
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                aria-label="Close Tool Drawer"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">{renderVault()}</div>
          </div>
        </div>
      )}

      <TransitionLibraryModal
        open={transitionLibraryOpen}
        onClose={() => {
          setTransitionLibraryOpen(false);
          setIsDraggingTransition(false);
        }}
        seams={timelineSeams}
        activeSeamId={activeSeamId}
        onSelectSeamId={setActiveSeamId}
        selectedClip={selectedClip}
        assets={assets}
        clips={clips}
        onApplyTransitionToSeam={handleApplyTransitionToSeam}
        onApplyTransitionToClip={(clipId, type, duration) => {
          const nextClips = applyTransitionBetweenClips(clips, clipId, type, duration);
          commitMutation(nextClips);
          const target = clips.find((c) => c.id === clipId);
          if (target) {
            setPlayhead(Number((target.startTime + Math.min(0.28, duration * 0.38)).toFixed(3)));
          }
        }}
        onPreviewTransitionHover={setHoveredTransitionType}
        onDragTransitionChange={setIsDraggingTransition}
      />

      <AddMediaModal
        open={addMediaModal.open}
        mode={addMediaModal.mode}
        assets={assets}
        tracks={tracks}
        playhead={playhead}
        onClose={() => setAddMediaModal((prev) => ({ ...prev, open: false }))}
        onImportToTarget={({ files, destinationTrackId, placement, kind }) => {
          if (destinationTrackId === 'new') {
            const { newTrack, nextTracks } = createTrackInsertSpec(kind, tracks);
            handleImportFiles(files, newTrack.id, undefined, placement, nextTracks);
          } else {
            handleImportFiles(files, destinationTrackId, undefined, placement);
          }
        }}
        onAddExistingToTarget={({ asset, destinationTrackId, placement, kind }) => {
          if (destinationTrackId === 'new') {
            const { newTrack, nextTracks } = createTrackInsertSpec(kind, tracks);
            handleAddAssetToTimeline(asset, newTrack.id, placement, undefined, nextTracks);
          } else {
            handleAddAssetToTimeline(asset, destinationTrackId, placement);
          }
        }}
        onCreateEmptyTrackOnly={(kind) => handleAddTrack(kind)}
      />
      <FormatsModal open={formatsModalOpen} onClose={() => setFormatsModalOpen(false)} />
      <SettingsStorageModal
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        onClose={() => setSettingsModalOpen(false)}
        studioTheme={studioTheme}
        studioLanguage={studioLanguage}
        onChangeTheme={handleChangeStudioTheme}
        onChangeLanguage={handleChangeStudioLanguage}
        assets={assets}
        mediaCacheStats={
          cacheRef.current?.getCacheStats() ?? {
            imageCount: 0,
            videoCount: 0,
            failedVideoCount: 0,
          }
        }
        onClearTemporaryCache={handleClearTemporaryCache}
        snapshots={autoSaveSnapshots}
        lastSavedAt={lastSavedAt}
        onSaveSnapshotNow={() => writeSnapshotNow('manual')}
        onRestoreSnapshot={handleRestoreSnapshot}
        onClearSnapshots={() => {
          clearAutoSaveSnapshots();
          setAutoSaveSnapshots([]);
        }}
      />
      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        projectTitle={projectTitle}
        aspectRatio={aspectRatio}
        clips={clips}
        tracks={tracks}
        groups={groups}
        assets={assets}
        savedGallery={savedGallery}
        showWatermark={showWatermark}
        watermarkUnlocked={watermarkUnlocked}
        watermarkSettings={watermarkSettings}
        onRequestWatermarkAction={handleRequestWatermarkAction}
        onSaveToGallery={(res: ExportResult, adUnitId: string, renderedAspectRatio?: AspectRatio) => {
          setExportedCount((c) => {
            const next = c + 1;
            persistCurrentProject(next);
            return next;
          });
          setSavedGallery((prev) => {
            if (prev.some((g) => g.blobUrl === res.blobUrl)) return prev;
            return [
              {
                id: `gal_${Date.now().toString(36)}`,
                filename: res.filename,
                mimeType: res.mimeType,
                sizeBytes: res.sizeBytes,
                blobUrl: res.blobUrl,
                blob: res.blob,
                createdAt: Date.now(),
                aspectRatio: renderedAspectRatio ?? aspectRatio,
                adUnitId,
              },
              ...prev,
            ];
          });
        }}
      />
      <WatermarkAdModal
        open={watermarkAdModalOpen}
        onClose={() => setWatermarkAdModalOpen(false)}
        onAdCompleted={handleWatermarkAdCompleted}
      />
      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />
      <AutoPermissionPopup
        open={autoPermOpen}
        runtime={detectedAndroidRuntime}
        queueState={permissionQueue}
        onResolveStep={handleResolveSequentialPermission}
      />
      <ButtonNameHint />
      <OfflineIndicator />
    </div>
  );
}
