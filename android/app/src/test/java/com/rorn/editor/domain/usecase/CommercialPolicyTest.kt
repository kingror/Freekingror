package com.rorn.editor.domain.usecase

import com.rorn.editor.domain.math.ExportStorageEstimator
import com.rorn.editor.domain.model.AppUpdateStatus
import com.rorn.editor.domain.model.DailyNotificationDecision
import com.rorn.editor.domain.model.ExportPresetCatalog
import com.rorn.editor.domain.model.ExportProfileId
import com.rorn.editor.domain.model.NotificationSkipReason
import com.rorn.editor.domain.model.RornLanguage
import com.rorn.editor.domain.model.RornThemeCatalog
import com.rorn.editor.domain.model.RornThemeId
import com.rorn.editor.domain.model.UpdateGraceTrackingState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale

class CommercialPolicyTest {

    @Test
    fun updateGrace_allowsUsageBefore7Days_andBlocksAtExact7Days() {
        val t0 = 1_765_000_000_000L
        val firstSeen = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 100,
            availableVersionCode = 105,
            persistedTracking = UpdateGraceTrackingState(),
            nowMs = t0,
        )
        assertTrue(firstSeen.status is AppUpdateStatus.UpdateAvailableInGrace)
        assertEquals(t0, firstSeen.nextTrackingState.firstSeenAvailableAtMs)

        // Day 6 hour 23 -> still in grace
        val beforeExpiry = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 100,
            availableVersionCode = 105,
            persistedTracking = firstSeen.nextTrackingState,
            nowMs = t0 + AppUpdateGracePolicy.GRACE_PERIOD_MS - 3_600_000L,
        )
        assertTrue(beforeExpiry.status is AppUpdateStatus.UpdateAvailableInGrace)

        // Exact 7 days -> mandatory block
        val expired = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 100,
            availableVersionCode = 105,
            persistedTracking = beforeExpiry.nextTrackingState,
            nowMs = t0 + AppUpdateGracePolicy.GRACE_PERIOD_MS,
        )
        assertTrue(expired.status is AppUpdateStatus.MandatoryUpdateRequired)

        // Clock rollback tampering check after expiration -> monotonic maxObservedWallClockMs still blocks
        val clockRollbackAttempt = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 100,
            availableVersionCode = 105,
            persistedTracking = expired.nextTrackingState,
            nowMs = t0 + 10_000L,
        )
        assertTrue(clockRollbackAttempt.status is AppUpdateStatus.MandatoryUpdateRequired)

        // Offline tampering check after expiration -> still mandatory
        val offlineExpired = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 100,
            availableVersionCode = null,
            persistedTracking = expired.nextTrackingState,
            nowMs = t0 + AppUpdateGracePolicy.GRACE_PERIOD_MS + 60_000L,
        )
        assertTrue(offlineExpired.status is AppUpdateStatus.MandatoryUpdateRequired)

        // Catch up to 105 -> resets cleanly
        val updated = AppUpdateGracePolicy.evaluate(
            installedVersionCode = 105,
            availableVersionCode = 105,
            persistedTracking = expired.nextTrackingState,
            nowMs = t0 + AppUpdateGracePolicy.GRACE_PERIOD_MS + 120_000L,
        )
        assertTrue(updated.status is AppUpdateStatus.UpToDate)
        assertNull(updated.nextTrackingState.firstSeenAvailableAtMs)
    }

    @Test
    fun dailyNotification_enforcesLocal3To4PmWindow_cooldownAcrossZones_andOncePer24Hours() {
        val zone = ZoneId.of("America/Los_Angeles")
        val insideWindow = ZonedDateTime.of(2026, 12, 3, 15, 20, 0, 0, zone)
            .toInstant()
            .toEpochMilli()
        val outsideWindow = ZonedDateTime.of(2026, 12, 3, 16, 1, 0, 0, zone)
            .toInstant()
            .toEpochMilli()

        val allowFirst = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = insideWindow,
            zoneId = zone,
            remindersEnabled = true,
            hasPermission = true,
            lastNotifiedEpochDay = null,
            lastNotifiedAtMs = null,
        )
        assertTrue(allowFirst is DailyNotificationDecision.PostNow)
        val post = allowFirst as DailyNotificationDecision.PostNow

        val duplicateSameDay = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = insideWindow + 300_000L,
            zoneId = zone,
            remindersEnabled = true,
            hasPermission = true,
            lastNotifiedEpochDay = post.epochDay,
            lastNotifiedAtMs = post.sentAtMs,
        )
        assertEquals(
            DailyNotificationDecision.Skip(NotificationSkipReason.ALREADY_NOTIFIED_TODAY),
            duplicateSameDay,
        )

        // Clock rollback inside same local 3pm window later on an earlier calendar date -> still blocked by cooldown
        val earlierDateMs = ZonedDateTime.of(2026, 12, 1, 15, 25, 0, 0, zone)
            .toInstant()
            .toEpochMilli()
        val blockedByRollback = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = earlierDateMs,
            zoneId = zone,
            remindersEnabled = true,
            hasPermission = true,
            lastNotifiedEpochDay = null,
            lastNotifiedAtMs = post.sentAtMs,
        )
        assertEquals(
            DailyNotificationDecision.Skip(NotificationSkipReason.WITHIN_24H_COOLDOWN),
            blockedByRollback,
        )

        // Timezone flight east (Tokyo 3pm next calendar day only ~7 hours later) -> blocked by 20h floor
        val tokyoZone = ZoneId.of("Asia/Tokyo")
        val tokyo3PmSoonAfter = post.sentAtMs + 7L * 3_600_000L
        val tokyoDay = ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(tokyo3PmSoonAfter), tokyoZone)
            .withHour(15).withMinute(15)
            .toInstant().toEpochMilli()
        val blockedByCooldown = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = tokyoDay,
            zoneId = tokyoZone,
            remindersEnabled = true,
            hasPermission = true,
            lastNotifiedEpochDay = post.epochDay,
            lastNotifiedAtMs = post.sentAtMs,
        )
        assertEquals(
            DailyNotificationDecision.Skip(NotificationSkipReason.WITHIN_24H_COOLDOWN),
            blockedByCooldown,
        )

        val skipAfter4Pm = DailyReminderScheduleCalculator.evaluateDelivery(
            nowMs = outsideWindow,
            zoneId = zone,
            remindersEnabled = true,
            hasPermission = true,
            lastNotifiedEpochDay = null,
            lastNotifiedAtMs = null,
        )
        assertEquals(
            DailyNotificationDecision.Skip(NotificationSkipReason.OUTSIDE_LOCAL_WINDOW),
            skipAfter4Pm,
        )

        val nextPlan = DailyReminderScheduleCalculator.computeNextSchedulePlan(
            nowMs = insideWindow,
            zoneId = zone,
            lastNotifiedEpochDay = post.epochDay,
            lastNotifiedAtMs = post.sentAtMs,
            preferredMinuteInHour = 18,
        )
        assertEquals(15, nextPlan.localHour)
        assertEquals(18, nextPlan.localMinute)
        assertEquals(post.epochDay + 1, nextPlan.targetEpochDay)
    }

    @Test
    fun exportStorageEstimator_detectsInsufficientSpaceAndCalculatesHeadroom() {
        val balanced = ExportPresetCatalog.findById(ExportProfileId.BALANCED_1080P)
        val highQuality = ExportPresetCatalog.findById(ExportProfileId.HIGH_QUALITY)

        val lowCheck = ExportStorageEstimator.evaluate(
            timelineDurationMs = 60_000L,
            profile = highQuality,
            availableBytes = 50L * 1024L * 1024L, // 50 MB is far below 60s 4K HEVC output
        )
        assertFalse(lowCheck.isSufficient)
        assertTrue(lowCheck.deficitBytes > 0L)

        val okCheck = ExportStorageEstimator.evaluate(
            timelineDurationMs = 15_000L,
            profile = balanced,
            availableBytes = 512L * 1024L * 1024L, // 512 MB easily holds 15s 1080p clip
        )
        assertTrue(okCheck.isSufficient)
        assertEquals(0L, okCheck.deficitBytes)
    }

    @Test
    fun themeSystem_defaultsToPureBlackNeonAndSupportsAllThemes() {
        assertEquals(RornThemeId.PURE_BLACK_NEON, RornThemeId.fromStored(null))
        assertEquals(RornThemeId.PURE_BLACK_NEON, RornThemeId.fromStored("UNKNOWN"))
        assertEquals("Pure Black", RornThemeId.PURE_BLACK_NEON.displayName)
        assertEquals("Midnight Slate", RornThemeId.fromStored("MIDNIGHT_SLATE").displayName)
        assertEquals("High Contrast", RornThemeId.fromStored("HIGH_CONTRAST").displayName)
        assertEquals(0xFF000000L, RornThemeCatalog.PURE_BLACK_NEON.pureBlackHex)
        assertEquals(0xFF00FFFFL, RornThemeCatalog.PURE_BLACK_NEON.neonCyanHex)
        assertEquals(0xFF00F3FFL, RornThemeCatalog.PURE_BLACK_NEON.neonBlueHex)
    }

    @Test
    fun languageSystem_supportsSixLanguagesAndArabicRtlOnly() {
        assertEquals(6, RornLanguage.entries.size)
        assertEquals(
            listOf("en", "de", "ru", "fr", "pl", "ar"),
            RornLanguage.entries.map { it.bcp47Tag },
        )
        assertEquals(RornLanguage.ENGLISH, RornLanguage.fromStored(null))
        assertEquals(RornLanguage.ENGLISH, RornLanguage.fromStored("es"))
        assertEquals(RornLanguage.GERMAN, RornLanguage.fromStored("de-DE"))
        assertEquals(RornLanguage.RUSSIAN, RornLanguage.fromStored("RUSSIAN"))
        assertEquals(RornLanguage.FRENCH, RornLanguage.fromLanguageTag("fr_CA"))
        assertEquals(RornLanguage.POLISH, RornLanguage.fromLanguageTag("pl-PL"))
        assertEquals(RornLanguage.ARABIC, RornLanguage.fromLanguageTag("ar-EG,en-US"))

        assertTrue(RornLanguage.ARABIC.isRtl)
        assertFalse(RornLanguage.ENGLISH.isRtl)
        assertFalse(RornLanguage.GERMAN.isRtl)
        assertFalse(RornLanguage.RUSSIAN.isRtl)
        assertFalse(RornLanguage.FRENCH.isRtl)
        assertFalse(RornLanguage.POLISH.isRtl)

        assertEquals(
            RornLanguage.ARABIC,
            RornLanguage.resolveSystemDefaultOrEnglish(Locale.forLanguageTag("ar-SA")),
        )
        assertEquals(
            RornLanguage.ENGLISH,
            RornLanguage.resolveSystemDefaultOrEnglish(Locale.forLanguageTag("ja-JP")),
        )
    }
}
