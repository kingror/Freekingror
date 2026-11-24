import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  AlignHorizontalJustifyStart,
  ArrowRightLeft,
  AudioWaveform,
  BoxSelect,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Focus,
  Grid3X3,
  Hand,
  Lock,
  Magnet,
  Plus,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ClipGroup,
  InsertPlacement,
  MediaAsset,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TransitionType,
} from '../types/editor';
import {
  MAX_WAVEFORM_ZOOM,
  MIN_WAVEFORM_ZOOM,
  WAVEFORM_ZOOM_STEP,
  applyClipFadeEdit,
  canDeleteTrack,
  clampClipFadeEdit,
  clampTrimEdit,
  clampWaveformVerticalZoom,
  classifyMultiFingerTapGesture,
  classifyWaveformSampleLevel,
  computeAudioTrackRowHeightPx,
  computeFollowPlayheadScrollLeft,
  computeGridAwareSnapResult,
  computePinchZoomPxPerSec,
  computeTimelinePanOffset,
  computeTimelineWheelDelta,
  computeWaveformDetailBarHeightPct,
  computeZoomAnchoredScrollLeft,
  extractBeatMarkerTimes,
  findTimelineClipSeams,
  formatShortTime,
  formatWaveformGainDbLabel,
  getClipFadeDurations,
  getTimelineGridStep,
  getTrackDeletionSummary,
  isBeatMarker,
  isClipCompatibleWithTrack,
  isTrackIsolatedUnlocked,
  isWaveformPeakHot,
  type TimelineClipSeam,
} from '../engine/timelineMath';
import {
  findClipsInLassoRect,
  toggleClipInSelection,
} from '../engine/timelineSelection';
import { TRANSITION_LIBRARY } from '../engine/transitionsLibrary';
import { getTrackVolumePct } from '../engine/audioMixer';
import type { LiveAudioLevelSnapshot } from '../engine/audioEngine';
import { AudioMixerOverlay } from './AudioMixerOverlay';

interface TimelinePanelProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  groups?: ClipGroup[];
  assets: MediaAsset[];
  markers: TimelineMarker[];
  selectedClipId: string | null;
  selectedClipIds: string[];
  playhead: number;
  totalDuration: number;
  zoomPxPerSec: number;
  snapEnabled: boolean;
  gridSnapEnabled: boolean;
  beatSnapEnabled?: boolean;
  rippleEnabled: boolean;
  onSelectClip: (clipId: string) => void;
  onSelectClips: (clipIds: string[], primaryId: string | null) => void;
  onSeek: (time: number) => void;
  onZoomChange: (pxPerSec: number) => void;
  onToggleSnap: () => void;
  onToggleGridSnap: () => void;
  onToggleBeatSnap?: () => void;
  onToggleRipple: () => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'locked' | 'hidden' | 'solo') => void;
  onLockOtherTracks?: (trackId: string) => void;
  onOpenAddMedia: (kind: 'video' | 'audio') => void;
  onDeleteTrack: (trackId: string) => void;
  onAddMarker: () => void;
  onAutoBeatMarkers?: () => void;
  onRemoveMarker: (markerId: string) => void;
  onCompactGaps: () => void;
  onMoveClip: (clipId: string, newStartTime: number, targetTrackId?: string) => void;
  onMoveSelectedClips: (
    anchorClipId: string,
    targetAnchorStart: number,
    origStartsById: Record<string, number>
  ) => void;
  onTrimClip: (clipId: string, newStartTime: number, newDuration: number, newSourceOffset: number) => void;
  onChangeClipFade?: (clipId: string, edge: 'fadeIn' | 'fadeOut', seconds: number) => void;
  onCommitDragHistory?: (preDragClips: TimelineClip[]) => void;
  onNudgeClip: (deltaFrames: number) => void;
  onSplitClip: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: () => void;
  onDropAsset: (
    assetId: string,
    trackId: string,
    placement: InsertPlacement,
    startTime: number
  ) => void;
  onDropFiles: (files: FileList, trackId: string, startTime: number) => void;
  onDropTransitionOnSeam?: (
    seam: TimelineClipSeam,
    type: TransitionType,
    duration: number
  ) => void;
  onOpenTransitionLibraryForSeam?: (seam: TimelineClipSeam) => void;
  isDraggingTransitionFromLibrary?: boolean;
  mixerOpen?: boolean;
  onToggleMixer?: () => void;
  masterVolumePct?: number;
  masterMuted?: boolean;
  isPlaying?: boolean;
  getLiveAudioLevels?: () => LiveAudioLevelSnapshot;
  onChangeTrackVolume?: (trackId: string, volumePct: number) => void;
  onChangeTrackPan?: (trackId: string, pan: number) => void;
  onCommitTracksHistory?: (preDragTracks: TimelineTrack[]) => void;
  onChangeMasterVolume?: (volumePct: number) => void;
  onToggleMasterMute?: () => void;
  onAddAudioTrack?: () => void;
  onAddTrack?: (kind: 'video' | 'audio') => void;
  onResetMix?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

const TRACK_COLORS: Record<string, string> = {
  text: 'bg-pink-500/20 border-pink-400/50 text-pink-100',
  overlay: 'bg-violet-500/20 border-violet-400/50 text-violet-100',
  video: 'bg-sky-500/20 border-sky-400/50 text-sky-100',
  audio: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100',
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  tracks,
  clips,
  groups = [],
  assets,
  markers,
  selectedClipId,
  selectedClipIds,
  playhead,
  totalDuration,
  zoomPxPerSec,
  snapEnabled,
  gridSnapEnabled,
  beatSnapEnabled = false,
  rippleEnabled,
  onSelectClip,
  onSelectClips,
  onSeek,
  onZoomChange,
  onToggleSnap,
  onToggleGridSnap,
  onToggleBeatSnap,
  onToggleRipple,
  onToggleTrackFlag,
  onLockOtherTracks,
  onOpenAddMedia,
  onDeleteTrack,
  onAddMarker,
  onAutoBeatMarkers,
  onRemoveMarker,
  onCompactGaps,
  onMoveClip,
  onMoveSelectedClips,
  onTrimClip,
  onChangeClipFade,
  onCommitDragHistory,
  onNudgeClip,
  onSplitClip,
  onDuplicateClip,
  onDeleteClip,
  onDropAsset,
  onDropFiles,
  onDropTransitionOnSeam,
  onOpenTransitionLibraryForSeam,
  isDraggingTransitionFromLibrary = false,
  mixerOpen = false,
  onToggleMixer,
  masterVolumePct = 100,
  masterMuted = false,
  isPlaying = false,
  getLiveAudioLevels,
  onChangeTrackVolume,
  onChangeTrackPan,
  onCommitTracksHistory,
  onChangeMasterVolume,
  onToggleMasterMute,
  onAddAudioTrack,
  onAddTrack,
  onResetMix,
  onUndo,
  onRedo,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rulerScrollRef = useRef<HTMLDivElement>(null);
  const tracksViewportRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const preDragTracksRef = useRef<TimelineTrack[] | null>(null);
  const touchTapRef = useRef<{
    clipId: string;
    startX: number;
    startY: number;
    moved: boolean;
    ctrlOrMeta: boolean;
  } | null>(null);
  const touchLongPressTimerRef = useRef<number | null>(null);
  const touchGestureRef = useRef<{
    startTime: number;
    maxTouches: number;
    initialPinchDist: number | null;
    initialZoom: number;
    isPinching: boolean;
    maxMovementPx: number;
    startPoints: Record<number, { x: number; y: number }>;
  } | null>(null);
  const [gestureFeedback, setGestureFeedback] = useState<string | null>(null);
  const gestureTimerRef = useRef<number | null>(null);
  const trackRowHeight = 38;
  const [waveformZoom, setWaveformZoom] = useState(1);
  const [waveformPopoverOpen, setWaveformPopoverOpen] = useState(false);
  const [waveformSilenceDetail, setWaveformSilenceDetail] = useState(true);
  const [waveformPopoverPos, setWaveformPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const waveformControlRef = useRef<HTMLDivElement | null>(null);
  const waveformPopoverRef = useRef<HTMLDivElement | null>(null);
  const getTrackRowHeight = (track: TimelineTrack) =>
    computeAudioTrackRowHeightPx(track.type, waveformZoom, trackRowHeight);
  const totalTracksHeightPx = tracks.reduce(
    (sum, t) => sum + computeAudioTrackRowHeightPx(t.type, waveformZoom, trackRowHeight),
    0
  );
  const resolveTrackIndexAtY = (yPx: number) => {
    let acc = 0;
    for (let i = 0; i < tracks.length; i++) {
      acc += computeAudioTrackRowHeightPx(tracks[i].type, waveformZoom, trackRowHeight);
      if (yPx < acc) return i;
    }
    return Math.max(0, tracks.length - 1);
  };
  const [pendingDeleteTrack, setPendingDeleteTrack] = useState<TimelineTrack | null>(null);
  const [lassoMode, setLassoMode] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    origScrollLeft: number;
    origScrollTop: number;
    moved: boolean;
  } | null>(null);

  const showGestureBadge = (label: string) => {
    setGestureFeedback(label);
    if (gestureTimerRef.current !== null) {
      window.clearTimeout(gestureTimerRef.current);
    }
    gestureTimerRef.current = window.setTimeout(() => {
      setGestureFeedback(null);
      gestureTimerRef.current = null;
    }, 950);
  };

  useEffect(() => {
    return () => {
      if (gestureTimerRef.current !== null) {
        window.clearTimeout(gestureTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!waveformPopoverOpen) return;
    const syncPos = () => {
      const anchor = waveformControlRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const popWidth = 280;
      const popHeight = 205;
      const left = Math.max(8, Math.min(window.innerWidth - popWidth - 8, rect.right - popWidth));
      const preferBelow = rect.bottom + 6 + popHeight <= window.innerHeight - 8;
      const top = preferBelow
        ? rect.bottom + 6
        : Math.max(8, rect.top - popHeight - 6);
      setWaveformPopoverPos({ top, left });
    };
    syncPos();
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        waveformControlRef.current &&
        !waveformControlRef.current.contains(target) &&
        (!waveformPopoverRef.current || !waveformPopoverRef.current.contains(target))
      ) {
        setWaveformPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWaveformPopoverOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', syncPos);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', syncPos);
    };
  }, [waveformPopoverOpen]);

  const handleViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const count = e.touches.length;
    if (count >= 2) {
      clearTouchLongPress();
      touchTapRef.current = null;
    }
    const existing = touchGestureRef.current;
    const points: Record<number, { x: number; y: number }> = existing ? { ...existing.startPoints } : {};
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      if (!points[t.identifier]) {
        points[t.identifier] = { x: t.clientX, y: t.clientY };
      }
    }
    const pinchDist =
      count >= 2
        ? Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          )
        : existing?.initialPinchDist ?? null;

    touchGestureRef.current = {
      startTime: existing?.startTime ?? Date.now(),
      maxTouches: Math.max(existing?.maxTouches ?? 0, count),
      initialPinchDist: existing?.initialPinchDist ?? pinchDist,
      initialZoom: existing?.initialZoom ?? zoomPxPerSec,
      isPinching: existing?.isPinching ?? false,
      maxMovementPx: existing?.maxMovementPx ?? 0,
      startPoints: points,
    };
  };

  const handleViewportTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g) return;

    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      const orig = g.startPoints[t.identifier];
      if (orig) {
        const dist = Math.hypot(t.clientX - orig.x, t.clientY - orig.y);
        if (dist > g.maxMovementPx) {
          g.maxMovementPx = dist;
        }
      }
    }

    if (e.touches.length >= 2 && g.initialPinchDist && g.initialPinchDist > 8) {
      const currDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (g.isPinching || Math.abs(currDist - g.initialPinchDist) > 10) {
        g.isPinching = true;
        const nextZoom = computePinchZoomPxPerSec(
          g.initialZoom,
          g.initialPinchDist,
          currDist
        );
        if (nextZoom !== zoomPxPerSec) {
          onZoomChange(nextZoom);
        }
      }
    }
  };

  const handleViewportTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g) return;
    if (e.touches.length === 0) {
      if (!g.isPinching && g.maxTouches >= 2) {
        const action = classifyMultiFingerTapGesture({
          maxTouches: g.maxTouches,
          durationMs: Date.now() - g.startTime,
          maxMovementPx: g.maxMovementPx,
        });
        if (action === 'undo' && onUndo) {
          onUndo();
          showGestureBadge('2-Finger Undo');
        } else if (action === 'redo' && onRedo) {
          onRedo();
          showGestureBadge('3-Finger Redo');
        }
      }
      touchGestureRef.current = null;
    }
  };

  const clearTouchLongPress = () => {
    if (touchLongPressTimerRef.current !== null) {
      window.clearTimeout(touchLongPressTimerRef.current);
      touchLongPressTimerRef.current = null;
    }
  };

  const prevZoomRef = useRef(zoomPxPerSec);
  const prevPlayheadRef = useRef(playhead);

  const syncHorizontalScroll = (targetLeft: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const clamped = Math.max(0, Math.min(maxScroll, targetLeft));
    scroller.scrollLeft = clamped;
    if (rulerScrollRef.current) {
      rulerScrollRef.current.scrollLeft = clamped;
    }
  };

  useEffect(() => {
    return () => {
      clearTouchLongPress();
    };
  }, []);

  const activePendingDeleteTrack = pendingDeleteTrack
    ? tracks.find((t) => t.id === pendingDeleteTrack.id) ?? null
    : null;
  const pendingDeleteSummary = activePendingDeleteTrack
    ? getTrackDeletionSummary(activePendingDeleteTrack, clips)
    : null;

  useEffect(() => {
    if (!activePendingDeleteTrack) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingDeleteTrack(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePendingDeleteTrack]);
  const [lassoRect, setLassoRect] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    additive: boolean;
    baseIds: string[];
    moved: boolean;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    clipId: string;
    mode: 'move' | 'trimLeft' | 'trimRight' | 'fadeIn' | 'fadeOut';
    startClientX: number;
    startClientY: number;
    origStart: number;
    origDuration: number;
    origOffset: number;
    origFadeIn: number;
    origFadeOut: number;
    origTrackIndex: number;
    liveStart: number;
    liveDuration: number;
    liveFadeIn: number;
    liveFadeOut: number;
    liveTrackId: string;
    hoverTrackId: string | null;
    hoverTrackCompatible: boolean;
    selectedIds: string[];
    origStartsById: Record<string, number>;
    preDragClips: TimelineClip[];
    didMutate: boolean;
  } | null>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [hoveredSeamId, setHoveredSeamId] = useState<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    trackId: string;
    startTime: number;
    placement: InsertPlacement;
    label: string;
  } | null>(null);

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const transitionLabelMap = new Map(TRANSITION_LIBRARY.map((t) => [t.type, t]));
  const markerTimes = markers.map((m) => m.time);
  const beatMarkerTimes = extractBeatMarkerTimes(markers);
  const timelineSpan = Math.max(20, totalDuration + 6);
  const timelineWidthPx = Math.round(timelineSpan * zoomPxPerSec);
  const gridStepSec = getTimelineGridStep(zoomPxPerSec);

  // Keep clip lanes and ruler horizontally anchored to playhead / viewport center across zoom changes
  useLayoutEffect(() => {
    const prevZoom = prevZoomRef.current;
    prevZoomRef.current = zoomPxPerSec;
    if (prevZoom === zoomPxPerSec) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const nextScrollLeft = computeZoomAnchoredScrollLeft({
      prevZoom,
      nextZoom: zoomPxPerSec,
      playhead,
      currentScrollLeft: scroller.scrollLeft,
      viewportWidth: scroller.clientWidth,
      nextContentWidth: Math.max(scroller.clientWidth, timelineWidthPx),
    });
    syncHorizontalScroll(nextScrollLeft);
  }, [zoomPxPerSec, timelineWidthPx, playhead]);

  // Synchronize clip lanes horizontally whenever playhead moves outside visible bounds
  useEffect(() => {
    const prevPlayhead = prevPlayheadRef.current;
    prevPlayheadRef.current = playhead;
    if (Math.abs(playhead - prevPlayhead) < 1e-4) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const nextLeft = computeFollowPlayheadScrollLeft({
      playhead,
      zoomPxPerSec,
      currentScrollLeft: scroller.scrollLeft,
      viewportWidth: scroller.clientWidth,
      contentWidth: Math.max(scroller.clientWidth, timelineWidthPx),
    });
    if (Math.abs(nextLeft - scroller.scrollLeft) >= 1) {
      syncHorizontalScroll(nextLeft);
    }
  }, [playhead, zoomPxPerSec, timelineWidthPx]);

  const tickStep = zoomPxPerSec >= 75 ? 1 : zoomPxPerSec >= 40 ? 2 : 5;
  const rulerTicks: number[] = [];
  for (let t = 0; t <= timelineSpan; t += tickStep) {
    rulerTicks.push(t);
  }

  const gridLines: number[] = [];
  if (gridSnapEnabled) {
    const count = Math.floor(timelineSpan / gridStepSec);
    for (let i = 1; i <= count; i++) {
      gridLines.push(Number((i * gridStepSec).toFixed(3)));
    }
  }

  const clientXToTime = (clientX: number): number => {
    const container = scrollRef.current;
    if (!container) return 0;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left + container.scrollLeft;
    return Math.max(0, Number((x / zoomPxPerSec).toFixed(3)));
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(clientXToTime(e.clientX));
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 && e.pointerType === 'mouse') return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      onSeek(clientXToTime(e.clientX));
    }
  };

  const beginPanDrag = (e: React.PointerEvent) => {
    const scroller = scrollRef.current;
    const vp = tracksViewportRef.current;
    if (!scroller) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure on detached nodes
    }
    setPanDrag({
      startX: e.clientX,
      startY: e.clientY,
      origScrollLeft: scroller.scrollLeft,
      origScrollTop: vp?.scrollTop ?? 0,
      moved: false,
    });
  };

  const movePanDrag = (e: React.PointerEvent) => {
    if (!panDrag) return;
    const dist = Math.hypot(e.clientX - panDrag.startX, e.clientY - panDrag.startY);
    const next = computeTimelinePanOffset({
      origScrollLeft: panDrag.origScrollLeft,
      origScrollTop: panDrag.origScrollTop,
      startX: panDrag.startX,
      startY: panDrag.startY,
      currX: e.clientX,
      currY: e.clientY,
    });
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = next.scrollLeft;
    }
    if (rulerScrollRef.current) {
      rulerScrollRef.current.scrollLeft = next.scrollLeft;
    }
    if (tracksViewportRef.current) {
      tracksViewportRef.current.scrollTop = next.scrollTop;
    }
    if (!panDrag.moved && dist > 3) {
      setPanDrag((prev) => (prev ? { ...prev, moved: true } : null));
    }
  };

  const endPanDrag = () => {
    if (panDrag) {
      setPanDrag(null);
    }
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const scroller = scrollRef.current;
    const vp = tracksViewportRef.current;
    if (!scroller || !vp) return;
    const hasVerticalOverflow = vp.scrollHeight > vp.clientHeight + 2;
    const { scrollLeftDelta, scrollTopDelta } = computeTimelineWheelDelta({
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      shiftKey: e.shiftKey,
      hasVerticalOverflow,
    });
    if (scrollLeftDelta !== 0) {
      syncHorizontalScroll(scroller.scrollLeft + scrollLeftDelta);
    }
    if (scrollTopDelta !== 0 && hasVerticalOverflow) {
      vp.scrollTop = Math.max(0, vp.scrollTop + scrollTopDelta);
    }
  };

  const initiateClipDragSession = (
    targetEl: HTMLElement | null,
    pointerId: number,
    clientX: number,
    clientY: number,
    clip: TimelineClip,
    mode: 'move' | 'trimLeft' | 'trimRight' | 'fadeIn' | 'fadeOut',
    trIdx: number
  ) => {
    const activeIds =
      mode === 'move' && selectedClipIds.includes(clip.id) && selectedClipIds.length > 1
        ? selectedClipIds
        : [clip.id];
    if (activeIds.length === 1) {
      onSelectClips([clip.id], clip.id);
    }

    const origStartsById: Record<string, number> = {};
    for (const c of clips) {
      if (activeIds.includes(c.id)) {
        origStartsById[c.id] = c.startTime;
      }
    }

    const { fadeIn, fadeOut } = getClipFadeDurations(clip);

    if (targetEl) {
      try {
        targetEl.setPointerCapture(pointerId);
      } catch {
        // Ignore if pointer already lifted
      }
    }
    setDragState({
      clipId: clip.id,
      mode,
      startClientX: clientX,
      startClientY: clientY,
      origStart: clip.startTime,
      origDuration: clip.duration,
      origOffset: clip.sourceOffset,
      origFadeIn: fadeIn,
      origFadeOut: fadeOut,
      origTrackIndex: Math.max(0, trIdx),
      liveStart: clip.startTime,
      liveDuration: clip.duration,
      liveFadeIn: fadeIn,
      liveFadeOut: fadeOut,
      liveTrackId: clip.trackId,
      hoverTrackId: clip.trackId,
      hoverTrackCompatible: true,
      selectedIds: activeIds,
      origStartsById,
      preDragClips: clips,
      didMutate: false,
    });
  };

  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'trimLeft' | 'trimRight' | 'fadeIn' | 'fadeOut'
  ) => {
    if (e.button === 1 || (panMode && mode === 'move')) {
      e.stopPropagation();
      beginPanDrag(e);
      return;
    }

    const trIdx = tracks.findIndex((t) => t.id === clip.trackId);
    if (trIdx >= 0 && tracks[trIdx].locked) return;
    if (lassoMode && mode === 'move' && !e.ctrlKey && !e.metaKey) {
      return;
    }
    e.stopPropagation();

    if (mode === 'move' && (e.ctrlKey || e.metaKey)) {
      const nextSel = toggleClipInSelection(selectedClipIds, clip.id, true);
      onSelectClips(nextSel.selectedIds, nextSel.primaryId);
      return;
    }

    // On touch devices, allow swiping across clips to scroll natively;
    // tap selects the clip and holding ~260ms without moving initiates clip move drag.
    if (e.pointerType === 'touch' && mode === 'move') {
      clearTouchLongPress();
      const targetEl = e.currentTarget as HTMLElement;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      touchTapRef.current = {
        clipId: clip.id,
        startX,
        startY,
        moved: false,
        ctrlOrMeta: e.ctrlKey || e.metaKey,
      };
      touchLongPressTimerRef.current = window.setTimeout(() => {
        if (touchTapRef.current && touchTapRef.current.clipId === clip.id && !touchTapRef.current.moved) {
          touchTapRef.current = null;
          initiateClipDragSession(targetEl, pointerId, startX, startY, clip, 'move', trIdx);
        }
      }, 260);
      return;
    }

    initiateClipDragSession(
      e.currentTarget as HTMLElement,
      e.pointerId,
      e.clientX,
      e.clientY,
      clip,
      mode,
      trIdx
    );
  };

  const resolveHoveredTrackFromY = (clientY: number): TimelineTrack | undefined => {
    const laneEls = document.querySelectorAll<HTMLElement>('[data-track-row-id]');
    for (const el of laneEls) {
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        const id = el.dataset.trackRowId;
        const found = tracks.find((t) => t.id === id);
        if (found) return found;
      }
    }
    return undefined;
  };

  const moveClipDrag = (e: React.PointerEvent) => {
    if (panDrag) {
      movePanDrag(e);
      return;
    }
    if (touchTapRef.current && !dragState) {
      const dist = Math.hypot(
        e.clientX - touchTapRef.current.startX,
        e.clientY - touchTapRef.current.startY
      );
      if (dist > 6) {
        touchTapRef.current.moved = true;
        clearTouchLongPress();
      }
      return;
    }
    if (!dragState) return;
    const deltaSec = (e.clientX - dragState.startClientX) / zoomPxPerSec;
    const snapThreshold = 10 / zoomPxPerSec;
    const clipObj = clips.find((c) => c.id === dragState.clipId);
    const asset = clipObj ? assetMap.get(clipObj.assetId) : undefined;
    const maxAssetDur =
      asset && (asset.kind === 'video' || asset.kind === 'audio') ? asset.duration : undefined;

    if (dragState.mode === 'move') {
      let nextStart = Math.max(0, dragState.origStart + deltaSec);
      let guide: number | null = null;
      if (snapEnabled || gridSnapEnabled || beatSnapEnabled) {
        const res = computeGridAwareSnapResult({
          candidateTime: nextStart,
          clips,
          excludeClipIds: dragState.selectedIds,
          playhead,
          thresholdSeconds: snapThreshold,
          markerTimes,
          snapEnabled,
          gridSnapEnabled,
          beatSnapEnabled,
          beatMarkerTimes,
          gridStepSec,
          fps: 30,
        });
        nextStart = res.time;
        guide = res.snappedTo;
      }

      let nextTrackId: string | undefined;
      let hoverTrackId: string | null = dragState.liveTrackId;
      let hoverTrackCompatible = true;
      if (clipObj && dragState.selectedIds.length <= 1) {
        const domHovered = resolveHoveredTrackFromY(e.clientY);
        const laneDelta = Math.round((e.clientY - dragState.startClientY) / trackRowHeight);
        const fallbackTrack =
          tracks[Math.max(0, Math.min(tracks.length - 1, dragState.origTrackIndex + laneDelta))];
        const candTrack = domHovered ?? fallbackTrack;
        if (candTrack) {
          hoverTrackId = candTrack.id;
          const compatible = !candTrack.locked && isClipCompatibleWithTrack(clipObj, candTrack);
          hoverTrackCompatible = compatible;
          if (compatible) {
            nextTrackId = candTrack.id;
          }
        }
      }

      setSnapGuideTime(guide);
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              liveStart: nextStart,
              liveTrackId: nextTrackId ?? prev.liveTrackId,
              hoverTrackId,
              hoverTrackCompatible,
              didMutate: true,
            }
          : null
      );
      if (dragState.selectedIds.length > 1) {
        onMoveSelectedClips(dragState.clipId, Number(nextStart.toFixed(3)), dragState.origStartsById);
      } else {
        onMoveClip(dragState.clipId, Number(nextStart.toFixed(3)), nextTrackId);
      }
    } else if (dragState.mode === 'trimLeft') {
      let effectiveDelta = deltaSec;
      let guide: number | null = null;
      if (snapEnabled || gridSnapEnabled || beatSnapEnabled) {
        const candStart = Math.max(0, dragState.origStart + deltaSec);
        const res = computeGridAwareSnapResult({
          candidateTime: candStart,
          clips,
          excludeClipIds: [dragState.clipId],
          playhead,
          thresholdSeconds: snapThreshold,
          markerTimes,
          snapEnabled,
          gridSnapEnabled,
          beatSnapEnabled,
          beatMarkerTimes,
          gridStepSec,
          fps: 30,
        });
        if (res.snapKind !== null) {
          effectiveDelta = res.time - dragState.origStart;
          guide = res.snappedTo;
        }
      }
      const trimmed = clampTrimEdit(
        dragState.origStart,
        dragState.origDuration,
        dragState.origOffset,
        'trimLeft',
        effectiveDelta,
        0.3,
        maxAssetDur
      );
      setSnapGuideTime(guide);
      setDragState((prev) =>
        prev
          ? { ...prev, liveStart: trimmed.startTime, liveDuration: trimmed.duration, didMutate: true }
          : null
      );
      onTrimClip(dragState.clipId, trimmed.startTime, trimmed.duration, trimmed.sourceOffset);
    } else if (dragState.mode === 'trimRight') {
      let effectiveDelta = deltaSec;
      let guide: number | null = null;
      if (snapEnabled || gridSnapEnabled || beatSnapEnabled) {
        const candEnd = dragState.origStart + Math.max(0.3, dragState.origDuration + deltaSec);
        const res = computeGridAwareSnapResult({
          candidateTime: candEnd,
          clips,
          excludeClipIds: [dragState.clipId],
          playhead,
          thresholdSeconds: snapThreshold,
          markerTimes,
          snapEnabled,
          gridSnapEnabled,
          beatSnapEnabled,
          beatMarkerTimes,
          gridStepSec,
          fps: 30,
        });
        if (res.snapKind !== null) {
          effectiveDelta = res.time - dragState.origStart - dragState.origDuration;
          guide = res.snappedTo;
        }
      }
      const trimmed = clampTrimEdit(
        dragState.origStart,
        dragState.origDuration,
        dragState.origOffset,
        'trimRight',
        effectiveDelta,
        0.3,
        maxAssetDur
      );
      setSnapGuideTime(guide);
      setDragState((prev) =>
        prev
          ? { ...prev, liveStart: trimmed.startTime, liveDuration: trimmed.duration, didMutate: true }
          : null
      );
      onTrimClip(dragState.clipId, trimmed.startTime, trimmed.duration, trimmed.sourceOffset);
    } else if (dragState.mode === 'fadeIn' && clipObj) {
      const nextFadeIn = clampClipFadeEdit(
        applyClipFadeEdit(clipObj, 'fadeOut', dragState.origFadeOut),
        'fadeIn',
        dragState.origFadeIn + deltaSec
      );
      setSnapGuideTime(null);
      setDragState((prev) =>
        prev ? { ...prev, liveFadeIn: nextFadeIn, didMutate: true } : null
      );
      onChangeClipFade?.(dragState.clipId, 'fadeIn', nextFadeIn);
    } else if (dragState.mode === 'fadeOut' && clipObj) {
      const inwardDeltaSec = (dragState.startClientX - e.clientX) / zoomPxPerSec;
      const nextFadeOut = clampClipFadeEdit(
        applyClipFadeEdit(clipObj, 'fadeIn', dragState.origFadeIn),
        'fadeOut',
        dragState.origFadeOut + inwardDeltaSec
      );
      setSnapGuideTime(null);
      setDragState((prev) =>
        prev ? { ...prev, liveFadeOut: nextFadeOut, didMutate: true } : null
      );
      onChangeClipFade?.(dragState.clipId, 'fadeOut', nextFadeOut);
    }
  };

  const endClipDrag = () => {
    clearTouchLongPress();
    if (panDrag) {
      endPanDrag();
      return;
    }
    if (touchTapRef.current) {
      const tap = touchTapRef.current;
      touchTapRef.current = null;
      if (!tap.moved) {
        onSelectClips([tap.clipId], tap.clipId);
      }
      return;
    }
    if (dragState?.didMutate && onCommitDragHistory) {
      onCommitDragHistory(dragState.preDragClips);
    }
    setDragState(null);
    setSnapGuideTime(null);
  };

  const getRelativeLanePoint = (clientX: number, clientY: number) => {
    const el = lanesRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const maxH = Math.max(trackRowHeight, totalTracksHeightPx);
    return {
      x: Math.max(0, Math.min(timelineWidthPx, clientX - rect.left)),
      y: Math.max(0, Math.min(maxH, clientY - rect.top)),
    };
  };

  const startLassoDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || panMode) {
      beginPanDrag(e);
      return;
    }
    if (e.pointerType === 'touch' && !lassoMode) {
      // Allow native horizontal & vertical touch swiping on track lanes
      return;
    }
    if (e.button !== 0) return;
    const pt = getRelativeLanePoint(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    setLassoRect({
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
      additive: e.ctrlKey || e.metaKey || e.shiftKey,
      baseIds: e.ctrlKey || e.metaKey || e.shiftKey ? selectedClipIds : [],
      moved: false,
    });
  };

  const moveLassoDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panDrag) {
      movePanDrag(e);
      return;
    }
    if (!lassoRect) return;
    const pt = getRelativeLanePoint(e.clientX, e.clientY);
    const dist = Math.hypot(pt.x - lassoRect.startX, pt.y - lassoRect.startY);
    const hasMoved = lassoRect.moved || dist > 4;
    const nextState = {
      ...lassoRect,
      currX: pt.x,
      currY: pt.y,
      moved: hasMoved,
    };
    setLassoRect(nextState);

    if (hasMoved) {
      const tStart = Math.min(nextState.startX, nextState.currX) / zoomPxPerSec;
      const tEnd = Math.max(nextState.startX, nextState.currX) / zoomPxPerSec;
      const minTrackIdx = Math.max(
        0,
        resolveTrackIndexAtY(Math.min(nextState.startY, nextState.currY))
      );
      const maxTrackIdx = Math.min(
        Math.max(0, tracks.length - 1),
        resolveTrackIndexAtY(Math.max(nextState.startY, nextState.currY))
      );
      const hits = findClipsInLassoRect(clips, tracks, {
        startTime: tStart,
        endTime: tEnd,
        minTrackIdx,
        maxTrackIdx,
      });
      const merged = nextState.additive
        ? Array.from(new Set([...nextState.baseIds, ...hits]))
        : hits;
      onSelectClips(merged, merged[merged.length - 1] ?? null);
    }
  };

  const endLassoDrag = () => {
    if (panDrag) {
      endPanDrag();
      return;
    }
    if (!lassoRect) return;
    if (!lassoRect.moved && !lassoRect.additive) {
      onSelectClips([], null);
    }
    setLassoRect(null);
  };

  const computeDropSlot = (track: TimelineTrack, cursorTime: number) => {
    const laneClips = clips
      .filter((c) => c.trackId === track.id)
      .sort((a, b) => a.startTime - b.startTime);
    const laneEnd = laneClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);

    if (track.type === 'video' && laneClips.length > 0) {
      const firstClip = laneClips[0];
      if (cursorTime <= Math.max(0.85, firstClip.startTime + firstClip.duration * 0.28)) {
        return {
          trackId: track.id,
          startTime: 0,
          placement: 'front' as InsertPlacement,
          label: `Front ${track.label.split(' ')[0]} (Ripple)`,
        };
      }
      if (cursorTime >= Math.max(0, laneEnd - 0.65)) {
        return {
          trackId: track.id,
          startTime: Number(laneEnd.toFixed(2)),
          placement: 'back' as InsertPlacement,
          label: `Back ${track.label.split(' ')[0]} (${formatShortTime(laneEnd)})`,
        };
      }
    }

    const snapped =
      snapEnabled || gridSnapEnabled || beatSnapEnabled
        ? computeGridAwareSnapResult({
            candidateTime: cursorTime,
            clips,
            excludeClipIds: [],
            playhead,
            thresholdSeconds: 12 / zoomPxPerSec,
            markerTimes,
            snapEnabled,
            gridSnapEnabled,
            beatSnapEnabled,
            beatMarkerTimes,
            gridStepSec,
            fps: 30,
          }).time
        : cursorTime;
    return {
      trackId: track.id,
      startTime: Number(snapped.toFixed(2)),
      placement: 'time' as InsertPlacement,
      label: `${track.label.split(' ')[0]} @ ${formatShortTime(snapped)}`,
    };
  };

  const findNearestTrackSeam = (
    track: TimelineTrack,
    cursorTime: number
  ): TimelineClipSeam | null => {
    const trackSeams = findTimelineClipSeams(clips, [track]);
    if (trackSeams.length === 0) return null;
    let best: TimelineClipSeam | null = null;
    let bestDist = Infinity;
    for (const seam of trackSeams) {
      const dist = Math.abs(seam.time - cursorTime);
      if (dist < bestDist) {
        bestDist = dist;
        best = seam;
      }
    }
    return best;
  };

  const handleTrackDragOver = (e: React.DragEvent, track: TimelineTrack) => {
    if (track.locked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const cursorTime = clientXToTime(e.clientX);

    if (e.dataTransfer.types.includes('application/x-rorn-transition')) {
      const nearestSeam = findNearestTrackSeam(track, cursorTime);
      if (nearestSeam) {
        setHoveredSeamId(nearestSeam.id);
      }
      setDropPreview(null);
      return;
    }

    const slot = computeDropSlot(track, cursorTime);
    setDropPreview(slot);
  };

  const handleTrackDrop = (e: React.DragEvent, track: TimelineTrack) => {
    e.preventDefault();
    setDropPreview(null);
    setHoveredSeamId(null);
    if (track.locked) return;

    const cursorTime = clientXToTime(e.clientX);

    const transPayload = e.dataTransfer.getData('application/x-rorn-transition');
    if (transPayload) {
      try {
        const parsed = JSON.parse(transPayload) as {
          type?: TransitionType;
          duration?: number;
        };
        if (parsed.type) {
          const nearestSeam = findNearestTrackSeam(track, cursorTime);
          if (nearestSeam && onDropTransitionOnSeam) {
            onDropTransitionOnSeam(nearestSeam, parsed.type, parsed.duration ?? 0.7);
            return;
          }
        }
      } catch {
        // Ignore malformed transition payload
      }
      return;
    }

    const slot = computeDropSlot(track, cursorTime);

    const payload = e.dataTransfer.getData('application/x-rorn-asset');
    if (payload) {
      try {
        const parsed = JSON.parse(payload) as { assetId?: string };
        if (parsed.assetId) {
          onDropAsset(parsed.assetId, track.id, slot.placement, slot.startTime);
          return;
        }
      } catch {
        // Ignore malformed drag payload
      }
    }

    if (e.dataTransfer.files?.length) {
      onDropFiles(e.dataTransfer.files, track.id, slot.startTime);
    }
  };

  return (
    <section
      className="relative h-[272px] sm:h-[292px] lg:h-[304px] max-h-[48dvh] shrink-0 border-t border-white/10 bg-[#0D0F14] flex flex-col select-none"
      aria-label="Multi-Track Timeline"
    >
      {/* Timeline Action Toolbar */}
      <div className="h-10 shrink-0 border-b border-white/10 px-2 lg:px-3 flex items-center justify-between gap-1 bg-[#11141B] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onSplitClip}
            disabled={!selectedClipId}
            aria-label="Split Selected Clip"
            title="Split Selected Clip at Playhead"
            className="min-h-[34px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={onDuplicateClip}
            disabled={!selectedClipId}
            aria-label="Duplicate Clip"
            title="Duplicate Clip"
            className="min-h-[34px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden 2xl:inline">Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onDeleteClip}
            disabled={selectedClipIds.length === 0 && !selectedClipId}
            aria-label={
              selectedClipIds.length > 1
                ? `Delete ${selectedClipIds.length} Selected Clips`
                : 'Delete Clip'
            }
            title={
              selectedClipIds.length > 1
                ? `Delete ${selectedClipIds.length} Selected Clips`
                : rippleEnabled
                ? 'Ripple Delete Clip'
                : 'Delete Selected Clip'
            }
            className="min-h-[34px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">
              {selectedClipIds.length > 1 ? `Delete (${selectedClipIds.length})` : 'Delete'}
            </span>
          </button>

          {selectedClipIds.length > 1 && (
            <span
              data-testid="timeline-selection-count"
              className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono-tabular font-semibold text-amber-200 whitespace-nowrap"
            >
              {selectedClipIds.length} selected
            </span>
          )}

          <div className="hidden sm:flex items-center gap-0.5 border-l border-white/10 pl-1 ml-0.5">
            <button
              type="button"
              onClick={() => onNudgeClip(-1)}
              disabled={!selectedClipId}
              aria-label="Nudge Clip Left 1 Frame"
              title="Nudge -1 Frame"
              className="min-h-[32px] px-1 flex items-center rounded text-[11px] font-mono-tabular text-zinc-300 hover:bg-white/10 disabled:opacity-35"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              1f
            </button>
            <button
              type="button"
              onClick={() => onNudgeClip(1)}
              disabled={!selectedClipId}
              aria-label="Nudge Clip Right 1 Frame"
              title="Nudge +1 Frame"
              className="min-h-[32px] px-1 flex items-center rounded text-[11px] font-mono-tabular text-zinc-300 hover:bg-white/10 disabled:opacity-35"
            >
              1f
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onAddMarker}
            aria-label="Add Timeline Marker"
            title="Add Beat / Chapter Marker at Playhead (M)"
            className="min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 whitespace-nowrap"
          >
            <Flag className="w-3 h-3" />
            <span className="hidden xl:inline">Marker</span>
          </button>
          {onAutoBeatMarkers && (
            <button
              type="button"
              onClick={onAutoBeatMarkers}
              data-testid="timeline-beat-markers-btn"
              aria-label="Auto-Detect Audio Beats"
              title="Auto-Detect Audio Beat Markers from Waveform"
              className="min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border border-orange-500/35 bg-orange-500/10 text-[11px] font-medium text-orange-200 hover:bg-orange-500/20 whitespace-nowrap"
            >
              <Activity className="w-3 h-3 text-orange-300" />
              <span className="hidden xl:inline">Beats</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCompactGaps}
            aria-label="Close Track Gaps"
            title="Close All Empty Gaps on Selected Track"
            className="min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border border-white/15 bg-white/5 text-[11px] font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap"
          >
            <AlignHorizontalJustifyStart className="w-3 h-3 text-amber-300" />
            <span className="hidden 2xl:inline">Close Gaps</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAddMedia('video')}
            aria-label="Add Video to Timeline"
            data-testid="timeline-add-video-btn"
            className="min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border border-violet-500/35 bg-violet-500/10 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20 whitespace-nowrap"
          >
            <Plus className="w-3 h-3" /> Video
          </button>
          <button
            type="button"
            onClick={() => onOpenAddMedia('audio')}
            aria-label="Add Audio to Timeline"
            data-testid="timeline-add-audio-btn"
            className="min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 whitespace-nowrap"
          >
            <Plus className="w-3 h-3" /> Audio
          </button>

          {onToggleMixer && (
            <button
              type="button"
              onClick={onToggleMixer}
              aria-label="Toggle Multi-Track Audio Mixer"
              aria-pressed={mixerOpen}
              data-testid="toggle-audio-mixer-btn"
              title="Overlay Multi-Track Audio Mixer over Timeline"
              className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                mixerOpen
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100 shadow-sm'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Mixer</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleRipple}
            aria-label="Toggle Ripple Edit"
            aria-pressed={rippleEnabled}
            title="Ripple Edit (auto-shift clips on insert or delete)"
            className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              rippleEnabled
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Ripple</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setPanMode((m) => {
                const next = !m;
                if (next) setLassoMode(false);
                return next;
              })
            }
            data-testid="timeline-pan-toggle"
            aria-label="Scroll / Pan Timeline"
            aria-pressed={panMode}
            title="Pan & Scroll Timeline directly over clips (or use Mouse Wheel / Touch Swipe)"
            className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              panMode
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Scroll</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setLassoMode((m) => {
                const next = !m;
                if (next) setPanMode(false);
                return next;
              })
            }
            data-testid="timeline-lasso-toggle"
            aria-label="Toggle Lasso Multi-Select"
            aria-pressed={lassoMode}
            title="Lasso Multi-Select (or drag empty lane space / Ctrl+Click clips)"
            className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              lassoMode
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Lasso</span>
          </button>

          <button
            type="button"
            onClick={onToggleSnap}
            aria-label="Toggle Magnetic Snap"
            aria-pressed={snapEnabled}
            title="Magnetic Snapping (clip edges, markers & playhead)"
            className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              snapEnabled
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Snap</span>
          </button>

          <button
            type="button"
            onClick={onToggleGridSnap}
            data-testid="timeline-grid-toggle"
            aria-label="Toggle Visual Snap-to-Grid"
            aria-pressed={gridSnapEnabled}
            title={`Visual Snap-to-Grid (${gridStepSec}s grid + frame boundaries)`}
            className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              gridSnapEnabled
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Grid</span>
          </button>

          {onToggleBeatSnap && (
            <button
              type="button"
              onClick={onToggleBeatSnap}
              data-testid="timeline-beat-snap-toggle"
              aria-label="Toggle Auto-Snap to Beat"
              aria-pressed={beatSnapEnabled}
              title="Auto-Snap to Beat (automatically align clips to nearest detected beat marker)"
              className={`min-h-[30px] px-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                beatSnapEnabled
                  ? 'bg-orange-500/20 text-orange-200 border border-orange-500/45 shadow-xs'
                  : 'text-zinc-400 hover:bg-white/10'
              }`}
            >
              <AudioWaveform className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Beat Snap</span>
            </button>
          )}

          {/* Audio Waveform Vertical Zoom */}
          <div
            ref={waveformControlRef}
            data-testid="waveform-zoom-control"
            className="relative flex items-center gap-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/5 px-0.5 sm:px-1"
          >
            <AudioWaveform className="w-3 h-3 text-emerald-400 ml-0.5 shrink-0" />
            <button
              type="button"
              data-testid="waveform-zoom-out"
              onClick={() =>
                setWaveformZoom((z) => clampWaveformVerticalZoom(z - WAVEFORM_ZOOM_STEP))
              }
              disabled={waveformZoom <= MIN_WAVEFORM_ZOOM}
              aria-label="Decrease Audio Waveform Vertical Zoom"
              title="Decrease Waveform Height"
              className="min-h-[28px] min-w-[22px] flex items-center justify-center text-xs font-bold text-emerald-200 hover:text-white disabled:opacity-30"
            >
              -
            </button>
            <button
              type="button"
              data-testid="waveform-zoom-readout"
              onClick={() => setWaveformPopoverOpen((v) => !v)}
              aria-label="Waveform Vertical Zoom"
              aria-expanded={waveformPopoverOpen}
              aria-haspopup="dialog"
              className={`min-h-[28px] px-1 rounded text-[10px] sm:text-[11px] font-mono-tabular transition-colors ${
                waveformPopoverOpen || waveformZoom > 1
                  ? 'text-emerald-100 bg-emerald-500/20'
                  : 'text-emerald-200 hover:bg-emerald-500/15'
              }`}
            >
              {waveformZoom.toFixed(1)}x
            </button>
            <button
              type="button"
              data-testid="waveform-zoom-in"
              onClick={() =>
                setWaveformZoom((z) => clampWaveformVerticalZoom(z + WAVEFORM_ZOOM_STEP))
              }
              disabled={waveformZoom >= MAX_WAVEFORM_ZOOM}
              aria-label="Increase Audio Waveform Vertical Zoom"
              title="Amplify Waveform Peaks & Reveal Quiet Detail"
              className="min-h-[28px] min-w-[22px] flex items-center justify-center text-xs font-bold text-emerald-200 hover:text-white disabled:opacity-30"
            >
              +
            </button>

            {waveformPopoverOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={waveformPopoverRef}
                  role="dialog"
                  aria-label="Audio Waveform Vertical Zoom Controls"
                  data-testid="waveform-zoom-popover"
                  style={{ top: `${waveformPopoverPos.top}px`, left: `${waveformPopoverPos.left}px` }}
                  className="fixed z-[120] w-[280px] rounded-xl border border-emerald-500/35 bg-[#0D121B]/95 p-3 shadow-[0_18px_48px_rgba(0,0,0,0.8)] backdrop-blur-xl text-left"
                >
                  <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                    <span className="text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5 whitespace-nowrap">
                      <AudioWaveform className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      Waveform Zoom
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        data-testid="waveform-gain-db-label"
                        className="text-[10px] font-mono-tabular text-cyan-300 bg-cyan-500/10 border border-cyan-400/25 rounded px-1.5 py-0.5 whitespace-nowrap"
                      >
                        {formatWaveformGainDbLabel(waveformZoom)}
                      </span>
                      {waveformZoom !== 1 && (
                        <button
                          type="button"
                          data-testid="waveform-zoom-reset"
                          onClick={() => setWaveformZoom(1)}
                          className="text-[10px] font-medium text-zinc-300 hover:text-white underline underline-offset-2 whitespace-nowrap"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[10px] font-mono-tabular text-zinc-400">0.5x</span>
                    <input
                      type="range"
                      data-testid="waveform-zoom-slider"
                      aria-label="Audio Waveform Vertical Zoom Scale"
                      min={MIN_WAVEFORM_ZOOM}
                      max={MAX_WAVEFORM_ZOOM}
                      step={0.1}
                      value={waveformZoom}
                      onChange={(e) =>
                        setWaveformZoom(clampWaveformVerticalZoom(Number(e.target.value)))
                      }
                      className="flex-1 studio-slider"
                    />
                    <span className="text-[10px] font-mono-tabular text-zinc-400">4.0x</span>
                  </div>

                  <div className="mt-2 grid grid-cols-5 gap-1">
                    {[0.5, 1, 2, 3, 4].map((preset) => {
                      const active = Math.abs(waveformZoom - preset) < 0.05;
                      return (
                        <button
                          key={preset}
                          type="button"
                          data-testid={`waveform-preset-${preset}`}
                          onClick={() => setWaveformZoom(preset)}
                          className={`py-1 rounded text-[10px] font-mono-tabular font-semibold transition-colors ${
                            active
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          {preset}x
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-testid="waveform-silence-detail-toggle"
                    aria-pressed={waveformSilenceDetail}
                    onClick={() => setWaveformSilenceDetail((v) => !v)}
                    className={`mt-2.5 w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] border transition-colors ${
                      waveformSilenceDetail
                        ? 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className="font-medium">Quiet &amp; Silence Detail</span>
                    <span className="text-[10px] font-mono-tabular font-semibold">
                      {waveformSilenceDetail ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>,
                document.body
              )}
          </div>

          <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#0B0D12] px-0.5 sm:px-1">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(24, zoomPxPerSec - 14))}
              aria-label="Zoom Out Timeline"
              className="min-h-[28px] min-w-[26px] flex items-center justify-center text-zinc-300 hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] sm:text-[11px] font-mono-tabular text-zinc-400 w-8 sm:w-9 text-center">
              {Math.round((zoomPxPerSec / 64) * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(180, zoomPxPerSec + 14))}
              aria-label="Zoom In Timeline"
              className="min-h-[28px] min-w-[26px] flex items-center justify-center text-zinc-300 hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Pinned Track Header Title + Time Ruler */}
      <div className="h-7 shrink-0 flex border-b border-white/10 bg-[#11141C]">
        <div className="w-[144px] sm:w-[214px] shrink-0 border-r border-white/10 bg-[#0E1117] px-1.5 sm:px-2 flex items-center justify-between gap-1 text-[10px] font-mono-tabular text-zinc-400">
          <span data-testid="timeline-tracks-count" className="truncate">
            TRACKS ({tracks.length})
          </span>
          {onAddTrack && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                data-testid="add-video-track-btn"
                onClick={() => onAddTrack('video')}
                aria-label="Add Video Track"
                title="Add Video Overlay Track"
                className="px-1 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 text-violet-200 text-[9px] font-semibold leading-none"
              >
                +V
              </button>
              <button
                type="button"
                data-testid="add-audio-track-btn"
                onClick={() => onAddTrack('audio')}
                aria-label="Add Audio Track"
                title="Add Audio Track"
                className="px-1 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-200 text-[9px] font-semibold leading-none"
              >
                +A
              </button>
            </div>
          )}
        </div>

        {/* Sticky Time Ruler (Horizontally synced with Lanes) */}
        <div
          ref={rulerScrollRef}
          onWheel={handleTimelineWheel}
          data-testid="timeline-ruler-scroller"
          className="flex-1 min-w-0 overflow-hidden bg-[#11141C]"
        >
          <div
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            style={{ minWidth: '100%', width: `${timelineWidthPx}px` }}
            className="h-7 relative cursor-ew-resize"
            role="slider"
            aria-label="Timeline Playhead Scrubber"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalDuration)}
            aria-valuenow={Number(playhead.toFixed(1))}
            tabIndex={0}
          >
            {rulerTicks.map((t) => (
              <div
                key={t}
                style={{ left: `${t * zoomPxPerSec}px` }}
                className="absolute top-0 bottom-0 border-l border-white/15 pl-1 flex items-end pb-0.5"
              >
                <span className="text-[9px] font-mono-tabular text-zinc-500 leading-none">
                  {formatShortTime(t)}
                </span>
              </div>
            ))}

            {/* Timeline Beat / Chapter Markers */}
            {markers.map((m) => {
              const beat = isBeatMarker(m);
              return (
                <div
                  key={m.id}
                  data-testid={`timeline-marker-${m.id}`}
                  style={{ left: `${m.time * zoomPxPerSec}px` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSeek(m.time);
                  }}
                  title={`${m.label} (${formatShortTime(m.time)}) — click to jump`}
                  className={`absolute top-0.5 z-30 flex items-center gap-1 pl-1 pr-1 py-[1px] rounded-r border-l-2 text-zinc-950 text-[9px] font-bold shadow-sm cursor-pointer leading-tight ${
                    beat
                      ? 'bg-orange-400/95 border-orange-100 hover:bg-orange-300'
                      : 'bg-cyan-500/90 border-cyan-200 hover:bg-cyan-400'
                  }`}
                >
                  <span className="whitespace-nowrap">{m.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove marker ${m.label}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onRemoveMarker(m.id);
                    }}
                    className="hover:text-rose-800"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}

            {/* Playhead Cap on Ruler */}
            <div
              style={{ transform: `translateX(${playhead * zoomPxPerSec}px)` }}
              className="absolute top-0 bottom-0 left-0 w-[2px] bg-amber-400 pointer-events-none z-30"
            >
              <div className="w-3 h-3 -ml-[5px] bg-amber-400 rotate-45 -mt-0.5 rounded-[1px]" />
            </div>
          </div>
        </div>
      </div>

      {/* Main Track Headers + Scrollable Lanes (Vertical Scroll Container) */}
      <div
        ref={tracksViewportRef}
        onWheel={handleTimelineWheel}
        onTouchStart={handleViewportTouchStart}
        onTouchMove={handleViewportTouchMove}
        onTouchEnd={handleViewportTouchEnd}
        onTouchCancel={() => {
          touchGestureRef.current = null;
        }}
        data-testid="timeline-tracks-viewport"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain studio-scroll relative"
      >
        {gestureFeedback && (
          <div
            data-testid="timeline-gesture-toast"
            className="sticky top-1.5 left-1/2 -translate-x-1/2 z-40 w-max mx-auto px-2.5 py-1 rounded-md bg-cyan-500/90 text-slate-950 text-[10px] font-bold shadow-lg pointer-events-none"
          >
            {gestureFeedback}
          </div>
        )}
        <div className="flex min-h-full items-stretch">
          {/* Track Left Headers */}
          <div className="w-[144px] sm:w-[214px] shrink-0 border-r border-white/10 bg-[#0E1117] flex flex-col divide-y divide-white/5">
            {tracks.map((tr) => {
              const isIsolated = isTrackIsolatedUnlocked(tracks, tr.id);
              const allowDelete = canDeleteTrack(tracks);
              const trackKfCount = tr.keyframes?.length ?? 0;
              return (
                <div
                  key={tr.id}
                  data-testid={`track-header-${tr.id}`}
                  style={{ height: `${getTrackRowHeight(tr)}px` }}
                  className="px-1 sm:px-2 flex items-center justify-between gap-1 shrink-0 transition-[height] duration-150 ease-out"
                >
                  <div className="min-w-[20px] flex items-center gap-1 truncate">
                    <span className="text-[11px] font-medium text-zinc-200 truncate">
                      <span className="sm:hidden font-mono-tabular">{tr.label.split(' ')[0]}</span>
                      <span className="hidden sm:inline">{tr.label}</span>
                    </span>
                    {trackKfCount > 0 && (
                      <span
                        title={`${trackKfCount} Track Composition Keyframes`}
                        className="text-[9px] font-mono-tabular text-cyan-300 shrink-0"
                      >
                        ◆{trackKfCount}
                      </span>
                    )}
                    {(tr.type === 'audio' || getTrackVolumePct(tr) !== 100) && (
                      <span
                        data-testid={`track-volume-badge-${tr.id}`}
                        className="hidden md:inline text-[9px] font-mono-tabular text-emerald-300/85 shrink-0"
                      >
                        {getTrackVolumePct(tr)}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTrackFlag(tr.id, 'solo')}
                      aria-label={`Solo ${tr.label}`}
                      aria-pressed={Boolean(tr.solo)}
                      title={`Solo ${tr.label}`}
                      className={`px-1 py-0.5 rounded text-[10px] font-mono-tabular font-bold hover:bg-white/10 ${
                        tr.solo ? 'bg-amber-500 text-zinc-950' : 'text-zinc-500'
                      }`}
                    >
                      S
                    </button>
                    {tr.type === 'audio' || tr.type === 'video' ? (
                      <button
                        type="button"
                        onClick={() => onToggleTrackFlag(tr.id, 'muted')}
                        aria-label={`Mute ${tr.label}`}
                        aria-pressed={tr.muted}
                        className={`p-[3px] sm:p-1 rounded hover:bg-white/10 ${
                          tr.muted ? 'text-rose-400' : 'text-zinc-500'
                        }`}
                      >
                        {tr.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleTrackFlag(tr.id, 'hidden')}
                        aria-label={`Hide ${tr.label}`}
                        aria-pressed={tr.hidden}
                        className={`p-[3px] sm:p-1 rounded hover:bg-white/10 ${
                          tr.hidden ? 'text-rose-400' : 'text-zinc-500'
                        }`}
                      >
                        {tr.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleTrackFlag(tr.id, 'locked')}
                      aria-label={`Lock ${tr.label}`}
                      aria-pressed={tr.locked}
                      className={`p-[3px] sm:p-1 rounded hover:bg-white/10 ${
                        tr.locked ? 'text-amber-400' : 'text-zinc-500'
                      }`}
                    >
                      {tr.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    {onLockOtherTracks && (
                      <button
                        type="button"
                        onClick={() => onLockOtherTracks(tr.id)}
                        data-testid={`lock-others-track-${tr.id}`}
                        aria-label={
                          isIsolated
                            ? `Unlock other tracks from ${tr.label}`
                            : `Lock all other tracks except ${tr.label}`
                        }
                        aria-pressed={isIsolated}
                        title={
                          isIsolated
                            ? `All other tracks locked — click to unlock all`
                            : `Lock all other tracks except ${tr.label}`
                        }
                        className={`p-[3px] sm:p-1 rounded hover:bg-white/10 transition-colors ${
                          isIsolated
                            ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        <Focus className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`delete-track-${tr.id}`}
                      disabled={!allowDelete}
                      onClick={() => setPendingDeleteTrack(tr)}
                      aria-label={`Delete ${tr.label}`}
                      title={
                        allowDelete
                          ? `Delete ${tr.label}`
                          : 'At least one track must remain'
                      }
                      className="p-[3px] sm:p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Horizontally Scrollable Track Lanes */}
          <div
            ref={scrollRef}
            data-testid="timeline-lanes-scroller"
            onScroll={(e) => {
              if (rulerScrollRef.current) {
                rulerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDropPreview(null);
                setHoveredSeamId(null);
              }
            }}
            className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden studio-scroll relative bg-[#090B0F]"
          >
            <div
              style={{ minWidth: '100%', width: `${timelineWidthPx}px` }}
              className="relative min-h-full flex flex-col"
            >

            {/* Track Lanes (Drop Targets + Grid Overlay + Lasso + Clips) */}
            <div
              ref={lanesRef}
              data-testid="timeline-lanes-surface"
              onPointerDown={startLassoDrag}
              onPointerMove={moveLassoDrag}
              onPointerUp={endLassoDrag}
              onPointerCancel={endLassoDrag}
              className={`divide-y divide-white/5 relative ${
                panMode
                  ? 'touch-none cursor-grab active:cursor-grabbing'
                  : lassoMode
                  ? 'touch-none cursor-crosshair'
                  : 'touch-pan-x touch-pan-y'
              }`}
            >
              {/* Visual Snap-to-Grid Vertical Lines */}
              {gridSnapEnabled && (
                <div
                  data-testid="timeline-grid-overlay"
                  className="absolute inset-0 pointer-events-none z-0"
                >
                  {gridLines.map((t) => {
                    const isMajor = Math.abs(t - Math.round(t)) < 1e-4;
                    return (
                      <div
                        key={t}
                        style={{ left: `${t * zoomPxPerSec}px` }}
                        className={`absolute top-0 bottom-0 border-l ${
                          isMajor ? 'border-cyan-400/20' : 'border-white/[0.06]'
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              {/* Visual Auto-Snap to Beat Vertical Guides */}
              {beatSnapEnabled && beatMarkerTimes.length > 0 && (
                <div
                  data-testid="timeline-beat-overlay"
                  className="absolute inset-0 pointer-events-none z-5"
                >
                  {beatMarkerTimes.map((bt) => (
                    <div
                      key={bt}
                      style={{ left: `${bt * zoomPxPerSec}px` }}
                      className="absolute top-0 bottom-0 border-l border-dashed border-orange-400/55"
                    />
                  ))}
                </div>
              )}

              {/* Lasso Selection Marquee Rectangle */}
              {lassoRect && lassoRect.moved && (
                <div
                  data-testid="timeline-lasso-rect"
                  style={{
                    left: `${Math.min(lassoRect.startX, lassoRect.currX)}px`,
                    top: `${Math.min(lassoRect.startY, lassoRect.currY)}px`,
                    width: `${Math.max(2, Math.abs(lassoRect.currX - lassoRect.startX))}px`,
                    height: `${Math.max(2, Math.abs(lassoRect.currY - lassoRect.startY))}px`,
                  }}
                  className="absolute border border-amber-400 bg-amber-400/15 rounded-xs pointer-events-none z-35"
                />
              )}

              {tracks.map((tr) => {
                const trackClips = clips.filter((c) => c.trackId === tr.id);
                const trackSeams = findTimelineClipSeams(clips, [tr]);
                const isDropTarget = dropPreview?.trackId === tr.id;
                const isDragHovered = dragState?.hoverTrackId === tr.id;
                return (
                  <div
                    key={tr.id}
                    style={{ height: `${getTrackRowHeight(tr)}px` }}
                    onDragOver={(e) => handleTrackDragOver(e, tr)}
                    onDrop={(e) => handleTrackDrop(e, tr)}
                    data-track-row-id={tr.id}
                    data-testid={`track-lane-${tr.id}`}
                    className={`relative transition-[background-color,height] duration-150 ease-out ${
                      tr.locked ? 'opacity-65' : ''
                    } ${
                      isDropTarget
                        ? 'bg-amber-500/10'
                        : isDragHovered
                        ? dragState?.hoverTrackCompatible
                          ? 'bg-sky-500/12 ring-1 ring-inset ring-sky-400/40'
                          : 'bg-rose-500/10'
                        : ''
                    }`}
                  >
                    {/* Drag & Drop Ghost Preview Bar */}
                    {isDropTarget && dropPreview && (
                      <div
                        style={{
                          left: `${dropPreview.startTime * zoomPxPerSec}px`,
                          width: `${Math.max(76, 3.5 * zoomPxPerSec)}px`,
                        }}
                        className="absolute top-1 bottom-1 rounded-md border-2 border-dashed border-amber-400 bg-amber-500/20 pointer-events-none z-20 flex items-center px-2"
                      >
                        <span className="text-[10px] font-semibold text-amber-200 whitespace-nowrap">
                          {dropPreview.label}
                        </span>
                      </div>
                    )}

                    {trackClips.map((clip) => {
                      const leftPx = clip.startTime * zoomPxPerSec;
                      const widthPx = Math.max(28, clip.duration * zoomPxPerSec);
                      const isSelected =
                        clip.id === selectedClipId || selectedClipIds.includes(clip.id);
                      const isDraggingThis = dragState?.clipId === clip.id;
                      const asset = assetMap.get(clip.assetId);
                      const colorCls =
                        clip.kind === 'emoji'
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                          : TRACK_COLORS[tr.type] ?? TRACK_COLORS.video;
                      const totalKfCount =
                        clip.keyframes.length + (clip.audioKeyframes?.length ?? 0);
                      const { fadeIn, fadeOut } = getClipFadeDurations(clip);
                      const fadeInPx = Math.min(widthPx, Math.max(0, fadeIn * zoomPxPerSec));
                      const fadeOutPx = Math.min(widthPx, Math.max(0, fadeOut * zoomPxPerSec));
                      const fadeInPct =
                        clip.duration > 0 ? Math.min(100, (fadeIn / clip.duration) * 100) : 0;
                      const fadeOutPct =
                        clip.duration > 0 ? Math.min(100, (fadeOut / clip.duration) * 100) : 0;
                      const fadeInHandleLeftPx = Math.max(
                        10,
                        Math.min(widthPx - 24, fadeInPx - 6)
                      );
                      const fadeOutHandleRightPx = Math.max(
                        10,
                        Math.min(widthPx - 24, fadeOutPx - 6)
                      );
                      const showFadeHandles = widthPx >= 36;
                      const isBeatAligned =
                        beatMarkerTimes.length > 0 &&
                        beatMarkerTimes.some((bt) => Math.abs(bt - clip.startTime) <= 0.02);

                      return (
                        <div
                          key={clip.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Select clip ${clip.name}`}
                          aria-pressed={isSelected}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (e.ctrlKey || e.metaKey) {
                                const next = toggleClipInSelection(
                                  selectedClipIds,
                                  clip.id,
                                  true
                                );
                                onSelectClips(next.selectedIds, next.primaryId);
                              } else {
                                onSelectClip(clip.id);
                              }
                            }
                          }}
                          style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                          onPointerDown={(e) => startClipDrag(e, clip, 'move')}
                          onPointerMove={moveClipDrag}
                          onPointerUp={endClipDrag}
                          onPointerCancel={endClipDrag}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSeek(clientXToTime(e.clientX));
                          }}
                          data-testid={`timeline-clip-${clip.id}`}
                          data-start-time={clip.startTime.toFixed(2)}
                          data-beat-aligned={isBeatAligned ? 'true' : 'false'}
                          data-fade-in={fadeIn.toFixed(2)}
                          data-fade-out={fadeOut.toFixed(2)}
                          className={`group absolute top-1 bottom-1 rounded-md border overflow-visible transition-shadow ${
                            panMode
                              ? 'cursor-grab active:cursor-grabbing touch-none'
                              : isDraggingThis
                              ? 'cursor-grabbing touch-none'
                              : 'cursor-grab touch-pan-x touch-pan-y'
                          } ${colorCls} ${
                            isDraggingThis
                              ? 'ring-2 ring-amber-400 shadow-lg z-30'
                              : isSelected
                              ? 'ring-2 ring-amber-400 shadow-lg z-10'
                              : 'hover:brightness-110'
                          }`}
                        >
                          {/* Live Floating Trim / Move / Fade Telemetry Pill */}
                          {isDraggingThis && dragState && (
                            <div
                              data-testid="clip-drag-telemetry"
                              className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-zinc-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-200 whitespace-nowrap z-40 pointer-events-none shadow-md"
                            >
                              {dragState.mode === 'fadeIn'
                                ? `Fade In · ${dragState.liveFadeIn.toFixed(2)}s`
                                : dragState.mode === 'fadeOut'
                                ? `Fade Out · ${dragState.liveFadeOut.toFixed(2)}s`
                                : beatSnapEnabled && beatMarkerTimes.length > 0 && dragState.mode === 'move'
                                ? `${tr.label.split(' ')[0]} · Beat ${formatShortTime(dragState.liveStart)}`
                                : `${tr.label.split(' ')[0]} · In ${formatShortTime(dragState.liveStart)} · Dur ${formatShortTime(dragState.liveDuration)}`}
                            </div>
                          )}

                          <div className="relative w-full h-full rounded-md overflow-hidden">
                            {/* Visual Fade-In / Fade-Out Ramp Overlay */}
                            {(fadeInPct > 0 || fadeOutPct > 0) && (
                              <svg
                                viewBox="0 0 100 100"
                                preserveAspectRatio="none"
                                data-testid={`clip-fade-svg-${clip.id}`}
                                className="absolute inset-0 w-full h-full pointer-events-none z-10"
                              >
                                {fadeInPct > 0 && (
                                  <>
                                    <path
                                      d={`M 0 0 L ${fadeInPct.toFixed(2)} 0 Q ${(fadeInPct * 0.45).toFixed(2)} 30 0 100 Z`}
                                      fill="rgba(5, 8, 16, 0.54)"
                                    />
                                    <path
                                      d={`M 0 100 Q ${(fadeInPct * 0.45).toFixed(2)} 30 ${fadeInPct.toFixed(2)} 0`}
                                      fill="none"
                                      stroke="#fbbf24"
                                      strokeWidth="1.75"
                                      vectorEffect="non-scaling-stroke"
                                    />
                                  </>
                                )}
                                {fadeOutPct > 0 && (
                                  <>
                                    <path
                                      d={`M ${Math.max(0, 100 - fadeOutPct).toFixed(2)} 0 L 100 0 L 100 100 Q ${(100 - fadeOutPct * 0.45).toFixed(2)} 30 ${Math.max(0, 100 - fadeOutPct).toFixed(2)} 0 Z`}
                                      fill="rgba(5, 8, 16, 0.54)"
                                    />
                                    <path
                                      d={`M ${Math.max(0, 100 - fadeOutPct).toFixed(2)} 0 Q ${(100 - fadeOutPct * 0.45).toFixed(2)} 30 100 100`}
                                      fill="none"
                                      stroke="#fbbf24"
                                      strokeWidth="1.75"
                                      vectorEffect="non-scaling-stroke"
                                    />
                                  </>
                                )}
                              </svg>
                            )}

                            {/* Draggable Fade-In & Fade-Out Handles */}
                            {showFadeHandles && (
                              <>
                                <button
                                  type="button"
                                  data-testid={`clip-fade-in-${clip.id}`}
                                  aria-label={`Fade in ${clip.name}`}
                                  title={`Drag inward for Fade In (${fadeIn.toFixed(2)}s)`}
                                  style={{ left: `${fadeInHandleLeftPx}px` }}
                                  onPointerDown={(e) => startClipDrag(e, clip, 'fadeIn')}
                                  onPointerMove={moveClipDrag}
                                  onPointerUp={endClipDrag}
                                  onPointerCancel={endClipDrag}
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => {
                                    if (tr.locked) return;
                                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const delta = e.key === 'ArrowRight' ? 0.1 : -0.1;
                                      const next = clampClipFadeEdit(clip, 'fadeIn', fadeIn + delta);
                                      onCommitDragHistory?.(clips);
                                      onChangeClipFade?.(clip.id, 'fadeIn', next);
                                    }
                                  }}
                                  className={`absolute top-0 w-3 h-3 rounded-b-md flex items-center justify-center cursor-ew-resize touch-none z-30 transition-all ${
                                    fadeIn > 0 || (isDraggingThis && dragState?.mode === 'fadeIn')
                                      ? 'bg-amber-400 border border-zinc-950 text-zinc-950 opacity-100 shadow-sm'
                                      : 'bg-white/25 hover:bg-amber-400 border border-white/50 hover:border-zinc-950 opacity-65 group-hover:opacity-100'
                                  }`}
                                >
                                  <span className="w-1 h-1 rounded-full bg-current pointer-events-none" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`clip-fade-out-${clip.id}`}
                                  aria-label={`Fade out ${clip.name}`}
                                  title={`Drag inward for Fade Out (${fadeOut.toFixed(2)}s)`}
                                  style={{ right: `${fadeOutHandleRightPx}px` }}
                                  onPointerDown={(e) => startClipDrag(e, clip, 'fadeOut')}
                                  onPointerMove={moveClipDrag}
                                  onPointerUp={endClipDrag}
                                  onPointerCancel={endClipDrag}
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => {
                                    if (tr.locked) return;
                                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const delta = e.key === 'ArrowLeft' ? 0.1 : -0.1;
                                      const next = clampClipFadeEdit(clip, 'fadeOut', fadeOut + delta);
                                      onCommitDragHistory?.(clips);
                                      onChangeClipFade?.(clip.id, 'fadeOut', next);
                                    }
                                  }}
                                  className={`absolute top-0 w-3 h-3 rounded-b-md flex items-center justify-center cursor-ew-resize touch-none z-30 transition-all ${
                                    fadeOut > 0 || (isDraggingThis && dragState?.mode === 'fadeOut')
                                      ? 'bg-amber-400 border border-zinc-950 text-zinc-950 opacity-100 shadow-sm'
                                      : 'bg-white/25 hover:bg-amber-400 border border-white/50 hover:border-zinc-950 opacity-65 group-hover:opacity-100'
                                  }`}
                                >
                                  <span className="w-1 h-1 rounded-full bg-current pointer-events-none" />
                                </button>
                              </>
                            )}

                            {/* Left tactile trim handle */}
                            <button
                              type="button"
                              aria-label={`Trim start of ${clip.name}`}
                              onPointerDown={(e) => startClipDrag(e, clip, 'trimLeft')}
                              onPointerMove={moveClipDrag}
                              onPointerUp={endClipDrag}
                              onPointerCancel={endClipDrag}
                              className={`absolute left-0 top-0 bottom-0 w-3 sm:w-2.5 flex items-center justify-center cursor-ew-resize touch-none z-20 transition-colors ${
                                isSelected
                                  ? 'bg-amber-400/35 hover:bg-amber-400/75'
                                  : 'bg-white/10 hover:bg-amber-400/70'
                              }`}
                            >
                              <span className="w-[2px] h-3.5 rounded-full bg-white/75 pointer-events-none" />
                            </button>

                            {/* Waveform background for audio */}
                            {asset?.waveform && (
                              <div
                                data-testid={`clip-waveform-${clip.id}`}
                                data-waveform-zoom={waveformZoom.toFixed(1)}
                                data-silence-detail={waveformSilenceDetail ? 'on' : 'off'}
                                className={`absolute inset-0 flex items-center gap-[1px] px-3 pointer-events-none transition-opacity ${
                                  waveformZoom > 1 ? 'opacity-80' : 'opacity-45'
                                }`}
                              >
                                {waveformZoom > 1 && (
                                  <div
                                    aria-hidden="true"
                                    data-testid={`clip-waveform-floor-${clip.id}`}
                                    className="pointer-events-none absolute left-3 right-3 top-1/2 -translate-y-1/2 h-px bg-white/15"
                                  />
                                )}
                                {asset.waveform.map((val, idx) => {
                                  const heightPct = computeWaveformDetailBarHeightPct(
                                    val,
                                    waveformZoom,
                                    waveformSilenceDetail
                                  );
                                  const level = classifyWaveformSampleLevel(val, waveformZoom);
                                  const barColor =
                                    level === 'hot'
                                      ? 'bg-amber-300'
                                      : level === 'silence'
                                      ? 'bg-zinc-500/40'
                                      : level === 'quiet' && waveformZoom > 1 && waveformSilenceDetail
                                      ? 'bg-cyan-300/90'
                                      : 'bg-emerald-300';
                                  return (
                                    <div
                                      key={idx}
                                      data-sample-level={level}
                                      style={{ height: `${heightPct}%` }}
                                      className={`flex-1 rounded-full min-w-[1px] ${barColor}`}
                                    />
                                  );
                                })}
                              </div>
                            )}

                            {/* Audio keyframe envelope dots */}
                            {(clip.audioKeyframes ?? []).map((akf) => {
                              const pct = Math.max(
                                4,
                                Math.min(96, (akf.time / Math.max(0.1, clip.duration)) * 100)
                              );
                              const yPct = Math.max(
                                12,
                                Math.min(88, 100 - (akf.volume / 200) * 100)
                              );
                              return (
                                <div
                                  key={akf.id}
                                  style={{ left: `${pct}%`, top: `${yPct}%` }}
                                  className="absolute w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-amber-300 pointer-events-none z-10"
                                />
                              );
                            })}

                            {/* Clip label & indicators */}
                            {(() => {
                              const clipGroup = groups.find((g) => g.clipIds.includes(clip.id));
                              const hasOutgoingSeam = trackSeams.some(
                                (s) => s.leftClipId === clip.id && s.transition.type !== 'none'
                              );
                              return (
                                <div
                                  className={`relative z-10 pl-3.5 ${
                                    hasOutgoingSeam ? 'pr-16' : 'pr-3.5'
                                  } h-full flex items-center justify-between gap-1.5 pointer-events-none overflow-hidden`}
                                >
                                  <span className="text-[11px] font-medium truncate drop-shadow-xs">
                                    {clip.emojiConfig ? `${clip.emojiConfig.emoji} ${clip.name}` : clip.name}
                                  </span>
                                  {(clipGroup || clip.blurRegion?.enabled || clip.audio.targetLufs !== undefined || clip.speed !== 1 || totalKfCount > 0) && (
                                    <div className="flex items-center gap-1 shrink-0 text-[9.5px] font-mono-tabular bg-[#090B0F]/80 px-1.5 py-0.5 rounded">
                                      {clipGroup && (
                                        <span className="text-violet-300" title={`Group: ${clipGroup.name}`}>
                                          Grp
                                        </span>
                                      )}
                                      {clip.blurRegion?.enabled && (
                                        <span className="text-cyan-300" title="Selective Region Blur">
                                          Blur
                                        </span>
                                      )}
                                      {clip.audio.targetLufs !== undefined && (
                                        <span className="text-emerald-300">{clip.audio.targetLufs}LU</span>
                                      )}
                                      {clip.speed !== 1 && <span>{clip.speed}x</span>}
                                      {totalKfCount > 0 && (
                                        <span className="text-amber-300" title="Keyframed">
                                          ◆{totalKfCount}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Right tactile trim handle */}
                            <button
                              type="button"
                              aria-label={`Trim end of ${clip.name}`}
                              onPointerDown={(e) => startClipDrag(e, clip, 'trimRight')}
                              onPointerMove={moveClipDrag}
                              onPointerUp={endClipDrag}
                              onPointerCancel={endClipDrag}
                              className={`absolute right-0 top-0 bottom-0 w-3 sm:w-2.5 flex items-center justify-center cursor-ew-resize touch-none z-20 transition-colors ${
                                isSelected
                                  ? 'bg-amber-400/35 hover:bg-amber-400/75'
                                  : 'bg-white/10 hover:bg-amber-400/70'
                              }`}
                            >
                              <span className="w-[2px] h-3.5 rounded-full bg-white/75 pointer-events-none" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Between-Clip Transition Cut Seams (Drag & Drop or Click) */}
                    {trackSeams.map((seam) => {
                      const hasTrans = seam.transition.type !== 'none';
                      const transDef = transitionLabelMap.get(seam.transition.type);
                      const isSeamHovered = hoveredSeamId === seam.id;
                      const seamX = seam.time * zoomPxPerSec;

                      return (
                        <button
                          key={seam.id}
                          type="button"
                          data-testid={`timeline-seam-${seam.id}`}
                          data-transition-type={seam.transition.type}
                          aria-label={`Transition cut between ${seam.leftClipName} and ${seam.rightClipName}: ${
                            hasTrans ? transDef?.label ?? seam.transition.type : 'Hard Cut'
                          }`}
                          title={
                            hasTrans
                              ? `${transDef?.label ?? seam.transition.type} (${seam.transition.duration}s) — drop transition or click to change`
                              : 'Drop transition here or click to open Transition Library'
                          }
                          style={{ left: `${seamX}px` }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenTransitionLibraryForSeam?.(seam);
                          }}
                          onDragOver={(e) => {
                            if (!e.dataTransfer.types.includes('application/x-rorn-transition')) return;
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            setHoveredSeamId(seam.id);
                          }}
                          onDragLeave={(e) => {
                            e.stopPropagation();
                            if (hoveredSeamId === seam.id) setHoveredSeamId(null);
                          }}
                          onDrop={(e) => {
                            const payload = e.dataTransfer.getData('application/x-rorn-transition');
                            if (!payload) return;
                            e.preventDefault();
                            e.stopPropagation();
                            setHoveredSeamId(null);
                            try {
                              const parsed = JSON.parse(payload) as {
                                type?: TransitionType;
                                duration?: number;
                              };
                              if (parsed.type && onDropTransitionOnSeam) {
                                onDropTransitionOnSeam(seam, parsed.type, parsed.duration ?? 0.7);
                              }
                            } catch {
                              // Ignore malformed transition drag payload
                            }
                          }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 flex items-center justify-center gap-1 rounded-full border backdrop-blur-md transition-all cursor-pointer ${
                            isSeamHovered
                              ? 'h-8 px-2.5 scale-110 border-amber-300 bg-amber-500/85 text-zinc-950 font-bold shadow-[0_0_20px_rgba(245,158,11,0.75)]'
                              : isDraggingTransitionFromLibrary
                              ? 'h-7 px-2 border-cyan-300 bg-cyan-500/35 text-white animate-pulse shadow-[0_0_16px_rgba(34,211,238,0.55)]'
                              : hasTrans
                              ? 'h-5 px-1.5 border-cyan-400/70 bg-[#0B1220]/85 text-cyan-200 hover:bg-cyan-500/30 hover:scale-105 shadow-md'
                              : 'w-5 h-5 border-white/25 bg-[#0B0F17]/80 text-zinc-300 hover:border-cyan-400 hover:text-cyan-200 hover:scale-110'
                          }`}
                        >
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          {(hasTrans || isSeamHovered || isDraggingTransitionFromLibrary) && (
                            <span className="text-[9px] font-semibold whitespace-nowrap leading-none max-w-[66px] truncate">
                              {isSeamHovered
                                ? 'Drop Here'
                                : hasTrans
                                ? transDef?.label ?? seam.transition.type
                                : 'Drop'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Magnetic Snap Hairline Guide */}
            {snapGuideTime !== null && (
              <div
                style={{ transform: `translateX(${snapGuideTime * zoomPxPerSec}px)` }}
                className="absolute top-0 bottom-0 left-0 w-[1.5px] bg-sky-400/90 pointer-events-none z-25"
              />
            )}

            {/* Playhead Needle */}
            <div
              style={{ transform: `translateX(${playhead * zoomPxPerSec}px)` }}
              className="absolute top-0 bottom-0 left-0 w-[2px] bg-amber-400 pointer-events-none z-30"
            />
          </div>
        </div>
        </div>
      </div>

      {/* Track Deletion Confirmation Dialog */}
      {activePendingDeleteTrack && pendingDeleteSummary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-track-modal-title"
          data-testid="delete-track-modal"
          onClick={() => setPendingDeleteTrack(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#11141C] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4.5 h-4.5 text-rose-400" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="delete-track-modal-title"
                    className="text-sm sm:text-base font-semibold text-white truncate"
                  >
                    Delete Track &ldquo;{pendingDeleteSummary.trackLabel}&rdquo;?
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Confirm removal from timeline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteTrack(null)}
                aria-label="Cancel Track Deletion"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs text-zinc-300">
              {pendingDeleteSummary.clipCount > 0 ? (
                <>
                  <p>
                    Removing <strong className="text-white">{pendingDeleteSummary.trackLabel}</strong>{' '}
                    will also remove{' '}
                    <strong className="text-rose-300">
                      {pendingDeleteSummary.clipCount}{' '}
                      {pendingDeleteSummary.clipCount === 1 ? 'clip' : 'clips'}
                    </strong>{' '}
                    ({pendingDeleteSummary.totalClipDurationSec.toFixed(1)}s of content) placed on
                    this track.
                  </p>
                  <div className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 flex flex-wrap gap-1.5">
                    {pendingDeleteSummary.clipNames.slice(0, 4).map((name, idx) => (
                      <span
                        key={`${name}-${idx}`}
                        className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-zinc-200 max-w-[160px] truncate"
                      >
                        {name}
                      </span>
                    ))}
                    {pendingDeleteSummary.clipNames.length > 4 && (
                      <span className="px-2 py-0.5 text-[11px] text-zinc-400">
                        +{pendingDeleteSummary.clipNames.length - 4} more
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <p>
                  <strong className="text-white">{pendingDeleteSummary.trackLabel}</strong> currently
                  has no clips and will be removed from your timeline.
                </p>
              )}
              <p className="text-[11px] text-zinc-500">
                You can press Undo anytime to restore the track and its clips.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D1017] flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="cancel-delete-track-btn"
                onClick={() => setPendingDeleteTrack(null)}
                className="min-h-[36px] px-4 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-track-btn"
                onClick={() => {
                  const id = activePendingDeleteTrack.id;
                  setPendingDeleteTrack(null);
                  onDeleteTrack(id);
                }}
                className="min-h-[36px] px-4 rounded-lg bg-rose-500 text-xs font-semibold text-white hover:bg-rose-400 active:scale-[0.98] transition-all flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Track</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Translucent Multi-Track Audio Mixer Overlay */}
      <AudioMixerOverlay
        open={mixerOpen}
        tracks={tracks}
        clips={clips}
        assets={assets}
        playhead={playhead}
        isPlaying={isPlaying}
        masterVolumePct={masterVolumePct}
        masterMuted={masterMuted}
        getLiveAudioLevels={getLiveAudioLevels}
        onChangeTrackVolume={(trackId, vol) => onChangeTrackVolume?.(trackId, vol)}
        onChangeTrackPan={(trackId, pan) => onChangeTrackPan?.(trackId, pan)}
        onStartTrackDrag={() => {
          if (!preDragTracksRef.current) {
            preDragTracksRef.current = tracks.map((t) => ({ ...t }));
          }
        }}
        onCommitTrackDrag={() => {
          if (preDragTracksRef.current && onCommitTracksHistory) {
            onCommitTracksHistory(preDragTracksRef.current);
          }
          preDragTracksRef.current = null;
        }}
        onToggleTrackFlag={onToggleTrackFlag}
        onChangeMasterVolume={(vol) => onChangeMasterVolume?.(vol)}
        onToggleMasterMute={() => onToggleMasterMute?.()}
        onAddAudioTrack={() => onAddAudioTrack?.()}
        onResetMix={() => onResetMix?.()}
        onClose={() => onToggleMixer?.()}
      />
    </section>
  );
};
