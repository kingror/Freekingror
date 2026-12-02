import type { MediaAsset } from '../types/editor';

export const MIN_ANDROID_SDK = 24; // Android 7.0 Nougat
export const TARGET_ANDROID_SDK = 36; // Android 16 (Baklava / Latest)

export interface AndroidSdkProfile {
  apiLevel: number;
  androidVersion: string;
  codename: string;
  storageModel: string;
}

export const ANDROID_SDK_PROFILES: AndroidSdkProfile[] = [
  { apiLevel: 24, androidVersion: '7.0', codename: 'Nougat (Min SDK)', storageModel: 'Legacy Shared Storage' },
  { apiLevel: 26, androidVersion: '8.0', codename: 'Oreo', storageModel: 'Legacy + Notification Channels' },
  { apiLevel: 29, androidVersion: '10', codename: 'Q (Scoped)', storageModel: 'Scoped Storage + MediaStore' },
  { apiLevel: 30, androidVersion: '11', codename: 'Red Velvet', storageModel: 'Scoped + One-Time Mic/Cam' },
  { apiLevel: 33, androidVersion: '13', codename: 'Tiramisu', storageModel: 'Granular Media + Notifications' },
  { apiLevel: 34, androidVersion: '14', codename: 'Upside Down Cake', storageModel: 'Partial Selected Photos Access' },
  { apiLevel: 35, androidVersion: '15', codename: 'Vanilla Ice Cream', storageModel: 'Selected Media + Foreground Processing' },
  { apiLevel: 36, androidVersion: '16', codename: 'Android 16 (Latest)', storageModel: 'Granular Picker + Privacy Sandbox' },
];

export type PermissionCapability =
  | 'videoStorage'
  | 'audioStorage'
  | 'imageStorage'
  | 'partialMedia'
  | 'microphone'
  | 'camera'
  | 'notifications'
  | 'persistentStorage';

export type RuntimePermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface AndroidPermissionSpec {
  id: string;
  manifestPermission: string;
  label: string;
  capability: PermissionCapability;
  minApi: number;
  maxApi?: number;
  requiredForFeature: string;
  tier: 'core' | 'media' | 'optional';
}

const ALL_ANDROID_PERMISSIONS: AndroidPermissionSpec[] = [
  {
    id: 'perm_legacy_read',
    manifestPermission: 'android.permission.READ_EXTERNAL_STORAGE',
    label: 'Read External Storage',
    capability: 'videoStorage',
    minApi: 24,
    maxApi: 32,
    requiredForFeature: 'Import local 4K videos, overlays, and project assets (Android 7–12)',
    tier: 'core',
  },
  {
    id: 'perm_legacy_write',
    manifestPermission: 'android.permission.WRITE_EXTERNAL_STORAGE',
    label: 'Write External Storage',
    capability: 'persistentStorage',
    minApi: 24,
    maxApi: 28,
    requiredForFeature: 'Save exported MP4/MOV renders to Movies/RORN (Android 7–9)',
    tier: 'core',
  },
  {
    id: 'perm_read_media_video',
    manifestPermission: 'android.permission.READ_MEDIA_VIDEO',
    label: 'Video Library Access',
    capability: 'videoStorage',
    minApi: 33,
    requiredForFeature: 'Granular video gallery access without broad file exposure (Android 13–16)',
    tier: 'media',
  },
  {
    id: 'perm_read_media_images',
    manifestPermission: 'android.permission.READ_MEDIA_IMAGES',
    label: 'Photos & Overlays Access',
    capability: 'imageStorage',
    minApi: 33,
    requiredForFeature: 'Import PNG stickers, LUT plates, and still frames (Android 13–16)',
    tier: 'media',
  },
  {
    id: 'perm_read_media_audio',
    manifestPermission: 'android.permission.READ_MEDIA_AUDIO',
    label: 'Music & SFX Access',
    capability: 'audioStorage',
    minApi: 33,
    requiredForFeature: 'Import MP3/WAV/AAC soundtracks and audio stems (Android 13–16)',
    tier: 'media',
  },
  {
    id: 'perm_visual_user_selected',
    manifestPermission: 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    label: 'Selected Photos & Videos Picker',
    capability: 'partialMedia',
    minApi: 34,
    requiredForFeature: 'Privacy-preserving partial media selection on Android 14–16',
    tier: 'media',
  },
  {
    id: 'perm_record_audio',
    manifestPermission: 'android.permission.RECORD_AUDIO',
    label: 'Microphone (Voiceover)',
    capability: 'microphone',
    minApi: 24,
    requiredForFeature: 'Record studio voiceovers directly onto timeline audio tracks',
    tier: 'optional',
  },
  {
    id: 'perm_camera',
    manifestPermission: 'android.permission.CAMERA',
    label: 'Camera Capture',
    capability: 'camera',
    minApi: 24,
    requiredForFeature: 'Capture live B-roll clips straight into the project vault',
    tier: 'optional',
  },
  {
    id: 'perm_post_notifications',
    manifestPermission: 'android.permission.POST_NOTIFICATIONS',
    label: 'Export & Render Alerts',
    capability: 'notifications',
    minApi: 33,
    requiredForFeature: 'Notify when long 4K renders complete in background (Android 13–16)',
    tier: 'optional',
  },
];

export const AUTO_PERMISSION_STORAGE_KEY = 'rorn_auto_perm_ack_api';

export interface DetectedAndroidRuntime {
  isAndroid: boolean;
  apiLevel: number;
  androidVersion: string;
  profile: AndroidSdkProfile;
  requiredPermissions: AndroidPermissionSpec[];
}

const ANDROID_VERSION_TO_API: Array<{ major: number; minor?: number; api: number }> = [
  { major: 16, api: 36 },
  { major: 15, api: 35 },
  { major: 14, api: 34 },
  { major: 13, api: 33 },
  { major: 12, api: 31 },
  { major: 11, api: 30 },
  { major: 10, api: 29 },
  { major: 9, api: 28 },
  { major: 8, minor: 1, api: 27 },
  { major: 8, api: 26 },
  { major: 7, minor: 1, api: 25 },
  { major: 7, api: 24 },
];

/**
 * Automatically detects the running Android OS version from navigator.userAgent
 * and maps it to the exact permissions required by that Android API level (24..36).
 */
export function detectAndroidRuntime(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
): DetectedAndroidRuntime {
  const match = /Android\s+(\d+)(?:\.(\d+))?/i.exec(userAgent || '');
  if (!match) {
    const profile = getAndroidSdkProfile(TARGET_ANDROID_SDK);
    return {
      isAndroid: false,
      apiLevel: profile.apiLevel,
      androidVersion: profile.androidVersion,
      profile,
      requiredPermissions: getAndroidPermissionMatrix(profile.apiLevel).filter(
        (p) => p.tier !== 'optional' || p.capability === 'notifications'
      ),
    };
  }

  const major = Number(match[1]);
  const minor = match[2] !== undefined ? Number(match[2]) : undefined;

  let resolvedApi = TARGET_ANDROID_SDK;
  if (major < 7) {
    resolvedApi = MIN_ANDROID_SDK;
  } else if (major >= 16) {
    resolvedApi = TARGET_ANDROID_SDK;
  } else {
    const exact =
      ANDROID_VERSION_TO_API.find(
        (m) => m.major === major && (m.minor === undefined || m.minor === minor)
      ) ?? ANDROID_VERSION_TO_API.find((m) => m.major === major);
    resolvedApi = clampAndroidApiLevel(exact ? exact.api : TARGET_ANDROID_SDK);
  }

  const profile = getAndroidSdkProfile(resolvedApi);
  return {
    isAndroid: true,
    apiLevel: resolvedApi,
    androidVersion: `${major}${minor !== undefined ? `.${minor}` : ''}`,
    profile,
    requiredPermissions: getAndroidPermissionMatrix(resolvedApi).filter(
      (p) => p.tier !== 'optional' || p.capability === 'notifications'
    ),
  };
}

export function shouldTriggerAutoPermissionPopup(
  readStorage: (key: string) => string | null,
  runtime: DetectedAndroidRuntime
): boolean {
  try {
    const acked = readStorage(AUTO_PERMISSION_STORAGE_KEY);
    return acked !== String(runtime.apiLevel);
  } catch {
    return false;
  }
}

export async function requestAutoMatchedPermissions(
  runtime: DetectedAndroidRuntime
): Promise<BrowserPermissionSnapshot> {
  const caps = Array.from(new Set(runtime.requiredPermissions.map((p) => p.capability)));
  for (const cap of caps) {
    // Request only OS-appropriate runtime permissions without adding extra manual prompts
    await requestRuntimePermission(cap);
  }
  return queryBrowserPermissionsState();
}

export interface SequentialPermissionQueueState {
  apiLevel: number;
  isAndroid: boolean;
  permissions: AndroidPermissionSpec[];
  currentIndex: number;
  decisions: Record<string, RuntimePermissionState>;
  completed: boolean;
}

export interface PermissionReadinessSummary {
  totalCount: number;
  grantedCount: number;
  deniedCount: number;
  pendingCount: number;
  readyForEditing: boolean;
  readyForExport: boolean;
}

/**
 * Builds an ordered queue of permissions that still require user confirmation on startup,
 * skipping any already-granted permissions so native dialogs appear one-by-one sequentially.
 */
export function buildSequentialPermissionQueue(
  runtime: DetectedAndroidRuntime,
  initialSnapshot?: Partial<BrowserPermissionSnapshot>
): SequentialPermissionQueueState {
  const decisions: Record<string, RuntimePermissionState> = {};
  const pending: AndroidPermissionSpec[] = [];

  for (const perm of runtime.requiredPermissions) {
    const existing = initialSnapshot?.[perm.capability];
    if (existing === 'granted') {
      decisions[perm.id] = 'granted';
    } else {
      pending.push(perm);
    }
  }

  return {
    apiLevel: runtime.apiLevel,
    isAndroid: runtime.isAndroid,
    permissions: pending,
    currentIndex: 0,
    decisions,
    completed: pending.length === 0,
  };
}

/**
 * Records the decision for the active permission step and advances sequentially
 * to the next unresolved permission without navigating to a separate screen.
 */
export function resolveNextSequentialPermission(
  state: SequentialPermissionQueueState,
  permissionId: string,
  outcome: RuntimePermissionState
): SequentialPermissionQueueState {
  const nextDecisions: Record<string, RuntimePermissionState> = {
    ...state.decisions,
    [permissionId]: outcome,
  };
  const nextIndex = state.currentIndex + 1;
  const completed = nextIndex >= state.permissions.length;
  return {
    ...state,
    decisions: nextDecisions,
    currentIndex: completed ? state.permissions.length : nextIndex,
    completed,
  };
}

export function computePermissionReadiness(
  state: SequentialPermissionQueueState
): PermissionReadinessSummary {
  const totalCount = state.permissions.length;
  let grantedCount = 0;
  let deniedCount = 0;

  for (const perm of state.permissions) {
    const d = state.decisions[perm.id];
    if (d === 'granted') grantedCount += 1;
    else if (d === 'denied') deniedCount += 1;
  }

  const pendingCount = Math.max(0, totalCount - grantedCount - deniedCount);
  const videoPerm = state.permissions.find((p) => p.capability === 'videoStorage');
  const writePerm = state.permissions.find((p) => p.capability === 'persistentStorage');
  const videoGranted = !videoPerm || state.decisions[videoPerm.id] === 'granted';
  const writeGranted = !writePerm || state.decisions[writePerm.id] === 'granted';

  return {
    totalCount,
    grantedCount,
    deniedCount,
    pendingCount,
    readyForEditing: videoGranted,
    readyForExport: videoGranted && writeGranted,
  };
}

export function clampAndroidApiLevel(apiLevel: number): number {
  const rounded = Math.round(Number.isFinite(apiLevel) ? apiLevel : TARGET_ANDROID_SDK);
  return Math.max(MIN_ANDROID_SDK, Math.min(TARGET_ANDROID_SDK, rounded));
}

export function getAndroidSdkProfile(apiLevel: number): AndroidSdkProfile {
  const clamped = clampAndroidApiLevel(apiLevel);
  let match = ANDROID_SDK_PROFILES[0];
  for (const profile of ANDROID_SDK_PROFILES) {
    if (profile.apiLevel <= clamped) {
      match = profile;
    }
  }
  return match;
}

/**
 * Returns the exact set of Android runtime/manifest permissions required for the given API level
 * spanning minimum Android 7.0 (API 24) through Android 16 (API 36).
 */
export function getAndroidPermissionMatrix(apiLevel: number): AndroidPermissionSpec[] {
  const sdk = clampAndroidApiLevel(apiLevel);
  return ALL_ANDROID_PERMISSIONS.filter(
    (perm) => sdk >= perm.minApi && (perm.maxApi === undefined || sdk <= perm.maxApi)
  );
}

export type BrowserPermissionSnapshot = Record<PermissionCapability, RuntimePermissionState>;

export function createDefaultPermissionSnapshot(): BrowserPermissionSnapshot {
  return {
    videoStorage: 'granted',
    audioStorage: 'granted',
    imageStorage: 'granted',
    partialMedia: 'granted',
    microphone: 'prompt',
    camera: 'prompt',
    notifications: 'prompt',
    persistentStorage: 'prompt',
  };
}

export async function queryBrowserPermissionsState(): Promise<BrowserPermissionSnapshot> {
  const state = createDefaultPermissionSnapshot();
  if (typeof navigator === 'undefined') return state;

  if (navigator.permissions?.query) {
    const probes: Array<[PermissionCapability, string]> = [
      ['microphone', 'microphone'],
      ['camera', 'camera'],
      ['notifications', 'notifications'],
    ];
    await Promise.all(
      probes.map(async ([cap, permName]) => {
        try {
          const status = await navigator.permissions.query({
            name: permName as PermissionName,
          });
          if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
            state[cap] = status.state;
          }
        } catch {
          // Some browsers throw for unsupported permission names
        }
      })
    );
  }

  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') state.notifications = 'granted';
    else if (Notification.permission === 'denied') state.notifications = 'denied';
    else state.notifications = 'prompt';
  }

  if (navigator.storage?.persisted) {
    try {
      const persisted = await navigator.storage.persisted();
      state.persistentStorage = persisted ? 'granted' : 'prompt';
    } catch {
      // Ignore storage persistence query failures
    }
  }

  return state;
}

export async function requestRuntimePermission(
  capability: PermissionCapability
): Promise<RuntimePermissionState> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unsupported';
  }

  if (capability === 'videoStorage' || capability === 'audioStorage' || capability === 'imageStorage' || capability === 'partialMedia') {
    // Scoped file access in browser WebView is granted interactively via picker / drop
    return 'granted';
  }

  if (capability === 'persistentStorage') {
    if (!navigator.storage?.persist) return 'granted';
    try {
      const granted = await navigator.storage.persist();
      return granted ? 'granted' : 'prompt';
    } catch {
      return 'prompt';
    }
  }

  if (capability === 'notifications') {
    if (typeof Notification === 'undefined') return 'unsupported';
    try {
      const res = await Notification.requestPermission();
      return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'prompt';
    } catch {
      return 'prompt';
    }
  }

  if (capability === 'microphone' || capability === 'camera') {
    if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        capability === 'microphone' ? { audio: true } : { video: true }
      );
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return 'granted';
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      return name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'prompt';
    }
  }

  return 'prompt';
}

export interface TemporaryCacheStats {
  proxyCount: number;
  proxyTotalBytes: number;
  cachedImages: number;
  cachedVideos: number;
  failedVideos: number;
  estimatedTotalBytes: number;
}

export function computeTemporaryCacheStats(params: {
  assets: MediaAsset[];
  mediaCacheStats: { imageCount: number; videoCount: number; failedVideoCount: number };
}): TemporaryCacheStats {
  const { assets, mediaCacheStats } = params;
  const proxyAssets = assets.filter((a) => Boolean(a.proxySrc) || a.proxyStatus === 'ready');
  const proxyTotalBytes = proxyAssets.reduce(
    (sum, a) => sum + Math.max(0, a.proxySizeBytes ?? 0),
    0
  );
  // Estimate ~1.8 MB per decoded video buffer & ~0.6 MB per cached image texture in memory
  const decodedCacheBytes =
    mediaCacheStats.videoCount * 1_800_000 + mediaCacheStats.imageCount * 600_000;
  return {
    proxyCount: proxyAssets.length,
    proxyTotalBytes,
    cachedImages: mediaCacheStats.imageCount,
    cachedVideos: mediaCacheStats.videoCount,
    failedVideos: mediaCacheStats.failedVideoCount,
    estimatedTotalBytes: proxyTotalBytes + decodedCacheBytes,
  };
}

export function formatStorageBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}
