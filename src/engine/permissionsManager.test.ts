import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_PERMISSION_STORAGE_KEY,
  MIN_ANDROID_SDK,
  TARGET_ANDROID_SDK,
  buildSequentialPermissionQueue,
  clampAndroidApiLevel,
  computePermissionReadiness,
  computeTemporaryCacheStats,
  detectAndroidRuntime,
  formatStorageBytes,
  getAndroidPermissionMatrix,
  getAndroidSdkProfile,
  resolveNextSequentialPermission,
  shouldTriggerAutoPermissionPopup,
} from './permissionsManager';
import type { MediaAsset } from '../types/editor';

test('Android permission matrix scales accurately from min SDK Android 7 (API 24) to Android 16 (API 36)', () => {
  assert.equal(MIN_ANDROID_SDK, 24);
  assert.equal(TARGET_ANDROID_SDK, 36);
  assert.equal(clampAndroidApiLevel(19), 24);
  assert.equal(clampAndroidApiLevel(99), 36);

  const api24Perms = getAndroidPermissionMatrix(24).map((p) => p.manifestPermission);
  assert.ok(api24Perms.includes('android.permission.READ_EXTERNAL_STORAGE'));
  assert.ok(api24Perms.includes('android.permission.WRITE_EXTERNAL_STORAGE'));
  assert.ok(!api24Perms.includes('android.permission.READ_MEDIA_VIDEO'));
  assert.equal(getAndroidSdkProfile(24).androidVersion, '7.0');

  // Android 13 (API 33) introduces granular READ_MEDIA_* and POST_NOTIFICATIONS
  const api33Perms = getAndroidPermissionMatrix(33).map((p) => p.manifestPermission);
  assert.ok(api33Perms.includes('android.permission.READ_MEDIA_VIDEO'));
  assert.ok(api33Perms.includes('android.permission.READ_MEDIA_AUDIO'));
  assert.ok(api33Perms.includes('android.permission.POST_NOTIFICATIONS'));
  assert.ok(!api33Perms.includes('android.permission.READ_EXTERNAL_STORAGE'));

  // Android 14–16 (API 34..36) adds partial selected visual media permission
  const api36Perms = getAndroidPermissionMatrix(36).map((p) => p.manifestPermission);
  assert.ok(api36Perms.includes('android.permission.READ_MEDIA_VISUAL_USER_SELECTED'));
  assert.ok(api36Perms.includes('android.permission.RECORD_AUDIO'));
  assert.ok(api36Perms.includes('android.permission.CAMERA'));
  assert.equal(getAndroidSdkProfile(36).androidVersion, '16');
});

test('detectAndroidRuntime automatically matches device Android version and gates popup once per API', () => {
  const android7 = detectAndroidRuntime(
    'Mozilla/5.0 (Linux; Android 7.0; Nexus 6P) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(android7.isAndroid, true);
  assert.equal(android7.apiLevel, 24);
  assert.ok(
    android7.requiredPermissions.some(
      (p) => p.manifestPermission === 'android.permission.READ_EXTERNAL_STORAGE'
    )
  );
  assert.ok(
    !android7.requiredPermissions.some(
      (p) => p.manifestPermission === 'android.permission.READ_MEDIA_VIDEO'
    )
  );

  const android14 = detectAndroidRuntime(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(android14.isAndroid, true);
  assert.equal(android14.apiLevel, 34);
  assert.ok(
    android14.requiredPermissions.some(
      (p) => p.manifestPermission === 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED'
    )
  );

  const store = new Map<string, string>();
  assert.equal(shouldTriggerAutoPermissionPopup((k) => store.get(k) ?? null, android14), true);
  store.set(AUTO_PERMISSION_STORAGE_KEY, String(android14.apiLevel));
  assert.equal(shouldTriggerAutoPermissionPopup((k) => store.get(k) ?? null, android14), false);
});

test('sequential launch permission queue filters granted items and advances cleanly step-by-step', () => {
  const android14 = detectAndroidRuntime(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36'
  );
  let queue = buildSequentialPermissionQueue(android14, {
    audioStorage: 'granted',
    notifications: 'prompt',
  });

  // audioStorage should be skipped because it was already granted
  assert.ok(!queue.permissions.some((p) => p.capability === 'audioStorage'));
  assert.equal(queue.currentIndex, 0);
  assert.equal(queue.completed, false);

  const total = queue.permissions.length;
  assert.ok(total >= 2);

  // Grant step 0 (videoStorage), verify readiness updates
  const firstPerm = queue.permissions[0];
  queue = resolveNextSequentialPermission(queue, firstPerm.id, 'granted');
  assert.equal(queue.currentIndex, 1);
  assert.equal(queue.completed, false);

  let readiness = computePermissionReadiness(queue);
  assert.equal(readiness.grantedCount, 1);
  assert.equal(readiness.pendingCount, total - 1);
  assert.equal(readiness.readyForEditing, true);

  // Deny remaining permissions sequentially until queue finishes
  while (!queue.completed) {
    const curr = queue.permissions[queue.currentIndex];
    queue = resolveNextSequentialPermission(queue, curr.id, 'denied');
  }
  readiness = computePermissionReadiness(queue);
  assert.equal(queue.completed, true);
  assert.equal(readiness.pendingCount, 0);
  assert.equal(readiness.deniedCount, total - 1);
});

test('computeTemporaryCacheStats aggregates generated proxy bytes and cached element overhead', () => {
  const assets = [
    {
      id: 'a1',
      proxySrc: 'blob:http://localhost/proxy-1',
      proxyStatus: 'ready',
      proxySizeBytes: 2_400_000,
    },
    {
      id: 'a2',
      proxyStatus: 'none',
    },
  ] as unknown as MediaAsset[];

  const stats = computeTemporaryCacheStats({
    assets,
    mediaCacheStats: { imageCount: 2, videoCount: 1, failedVideoCount: 0 },
  });

  assert.equal(stats.proxyCount, 1);
  assert.equal(stats.proxyTotalBytes, 2_400_000);
  assert.equal(stats.cachedImages, 2);
  assert.equal(stats.cachedVideos, 1);
  assert.ok(stats.estimatedTotalBytes >= 2_400_000);
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(2048), '2.0 KB');
});

