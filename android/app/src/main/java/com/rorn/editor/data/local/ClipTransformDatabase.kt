package com.rorn.editor.data.local

import android.content.Context
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.rorn.editor.domain.model.ClipTransitionSpec
import com.rorn.editor.domain.model.FrameSnapshot
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.ProxyMode
import com.rorn.editor.domain.model.RornFontFamily
import com.rorn.editor.domain.model.TextAlignment
import com.rorn.editor.domain.model.TextOverlayStyle
import com.rorn.editor.domain.model.TimelineMarker
import com.rorn.editor.domain.model.TransitionEasing
import com.rorn.editor.domain.model.TransitionPhaseStyle
import com.rorn.editor.domain.model.TransitionType
import kotlinx.coroutines.flow.Flow

@Entity(
    tableName = "timeline_clips",
    indices = [Index(value = ["project_id", "z_index"])],
)
data class ClipEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "project_id") val projectId: String,
    @ColumnInfo(name = "track_id") val trackId: String,
    @ColumnInfo(name = "z_index") val zIndex: Int,
    @ColumnInfo(name = "media_uri") val mediaUri: String,
    @ColumnInfo(name = "is_overlay") val isOverlay: Boolean,
    @ColumnInfo(name = "start_ms") val startMs: Long,
    @ColumnInfo(name = "duration_ms") val durationMs: Long,
    @ColumnInfo(name = "source_offset_ms") val sourceOffsetMs: Long,
    @ColumnInfo(name = "media_aspect_ratio") val mediaAspectRatio: Float,
    @ColumnInfo(name = "transform_x") val transformX: Float = 0f,
    @ColumnInfo(name = "transform_y") val transformY: Float = 0f,
    @ColumnInfo(name = "transform_scale") val transformScale: Float = 1f,
    @ColumnInfo(name = "transform_scale_x") val transformScaleX: Float = 1f,
    @ColumnInfo(name = "transform_scale_y") val transformScaleY: Float = 1f,
    @ColumnInfo(name = "transform_aspect_locked") val transformAspectLocked: Boolean = true,
    @ColumnInfo(name = "transform_rotation_deg") val transformRotationDeg: Float = 0f,
    @ColumnInfo(name = "transform_opacity") val transformOpacity: Float = 1f,
    // v3 upgrades: Proxy, Freeze Frame, Full-Cycle Transitions, and Text Fonts & Styles
    @ColumnInfo(name = "proxy_uri") val proxyUri: String? = null,
    @ColumnInfo(name = "is_freeze_frame") val isFreezeFrame: Boolean = false,
    @ColumnInfo(name = "snapshot_uri") val snapshotUri: String? = null,
    @ColumnInfo(name = "transition_type") val transitionType: String = TransitionType.NONE.name,
    @ColumnInfo(name = "transition_in_style") val transitionInStyle: String = TransitionPhaseStyle.MATCH_MAIN.name,
    @ColumnInfo(name = "transition_out_style") val transitionOutStyle: String = TransitionPhaseStyle.MATCH_MAIN.name,
    @ColumnInfo(name = "transition_in_ms") val transitionInMs: Long = 350L,
    @ColumnInfo(name = "transition_hold_ms") val transitionHoldMs: Long = 150L,
    @ColumnInfo(name = "transition_out_ms") val transitionOutMs: Long = 350L,
    @ColumnInfo(name = "transition_easing") val transitionEasing: String = TransitionEasing.EASE_IN_OUT.name,
    @ColumnInfo(name = "is_text_layer") val isTextLayer: Boolean = false,
    @ColumnInfo(name = "text_content") val textContent: String = "",
    @ColumnInfo(name = "text_font_family") val textFontFamily: String = RornFontFamily.CLEAN_SANS.name,
    @ColumnInfo(name = "text_size_sp") val textSizeSp: Float = 34f,
    @ColumnInfo(name = "text_color_hex") val textColorHex: Long = 0xFFF3F6FA,
    @ColumnInfo(name = "text_stroke_color_hex") val textStrokeColorHex: Long = 0xFF000000,
    @ColumnInfo(name = "text_stroke_width_dp") val textStrokeWidthDp: Float = 2.5f,
    @ColumnInfo(name = "text_shadow_enabled") val textShadowEnabled: Boolean = true,
    @ColumnInfo(name = "text_shadow_radius_dp") val textShadowRadiusDp: Float = 6f,
    @ColumnInfo(name = "text_shadow_color_hex") val textShadowColorHex: Long = 0xCC00FFFF,
    @ColumnInfo(name = "text_pill_enabled") val textPillEnabled: Boolean = true,
    @ColumnInfo(name = "text_pill_color_hex") val textPillColorHex: Long = 0xCC000000,
    @ColumnInfo(name = "text_alignment") val textAlignment: String = TextAlignment.CENTER.name,
    @ColumnInfo(name = "text_letter_spacing_em") val textLetterSpacingEm: Float = 0.04f,
    @ColumnInfo(name = "updated_at_ms") val updatedAtMs: Long = System.currentTimeMillis(),
) {
    fun toDomain(): PreviewLayerSpec = PreviewLayerSpec(
        clipId = id,
        trackId = trackId,
        zIndex = zIndex,
        mediaUri = mediaUri,
        isOverlay = isOverlay,
        startMs = startMs,
        durationMs = durationMs,
        sourceOffsetMs = sourceOffsetMs,
        mediaAspectRatio = mediaAspectRatio,
        transform = NormalizedTransform(
            x = transformX,
            y = transformY,
            scaleX = transformScaleX,
            scaleY = transformScaleY,
            rotationDeg = transformRotationDeg,
            opacity = transformOpacity,
            aspectLocked = transformAspectLocked,
        ),
        proxyUri = proxyUri,
        isFreezeFrame = isFreezeFrame,
        snapshotUri = snapshotUri,
        transition = ClipTransitionSpec(
            type = enumValueOrDefault(transitionType, TransitionType.NONE),
            inStyle = enumValueOrDefault(transitionInStyle, TransitionPhaseStyle.MATCH_MAIN),
            outStyle = enumValueOrDefault(transitionOutStyle, TransitionPhaseStyle.MATCH_MAIN),
            inDurationMs = transitionInMs,
            holdDurationMs = transitionHoldMs,
            outDurationMs = transitionOutMs,
            easing = enumValueOrDefault(transitionEasing, TransitionEasing.EASE_IN_OUT),
        ),
        textOverlay = if (isTextLayer) {
            TextOverlayStyle(
                text = textContent,
                fontFamily = enumValueOrDefault(textFontFamily, RornFontFamily.CLEAN_SANS),
                fontSizeSp = textSizeSp,
                textColorHex = textColorHex,
                strokeColorHex = textStrokeColorHex,
                strokeWidthDp = textStrokeWidthDp,
                shadowEnabled = textShadowEnabled,
                shadowRadiusDp = textShadowRadiusDp,
                shadowColorHex = textShadowColorHex,
                backingPillEnabled = textPillEnabled,
                backingPillColorHex = textPillColorHex,
                alignment = enumValueOrDefault(textAlignment, TextAlignment.CENTER),
                letterSpacingEm = textLetterSpacingEm,
            )
        } else {
            null
        },
    )

    companion object {
        fun fromDomain(projectId: String, spec: PreviewLayerSpec): ClipEntity {
            val tx = spec.textOverlay
            return ClipEntity(
                id = spec.clipId,
                projectId = projectId,
                trackId = spec.trackId,
                zIndex = spec.zIndex,
                mediaUri = spec.mediaUri,
                isOverlay = spec.isOverlay,
                startMs = spec.startMs,
                durationMs = spec.durationMs,
                sourceOffsetMs = spec.sourceOffsetMs,
                mediaAspectRatio = spec.mediaAspectRatio,
                transformX = spec.transform.x,
                transformY = spec.transform.y,
                transformScale = spec.transform.uniformScale,
                transformScaleX = spec.transform.scaleX,
                transformScaleY = spec.transform.scaleY,
                transformAspectLocked = spec.transform.aspectLocked,
                transformRotationDeg = spec.transform.rotationDeg,
                transformOpacity = spec.transform.opacity,
                proxyUri = spec.proxyUri,
                isFreezeFrame = spec.isFreezeFrame,
                snapshotUri = spec.snapshotUri,
                transitionType = spec.transition.type.name,
                transitionInStyle = spec.transition.inStyle.name,
                transitionOutStyle = spec.transition.outStyle.name,
                transitionInMs = spec.transition.inDurationMs,
                transitionHoldMs = spec.transition.holdDurationMs,
                transitionOutMs = spec.transition.outDurationMs,
                transitionEasing = spec.transition.easing.name,
                isTextLayer = tx != null,
                textContent = tx?.text ?: "",
                textFontFamily = tx?.fontFamily?.name ?: RornFontFamily.CLEAN_SANS.name,
                textSizeSp = tx?.fontSizeSp ?: 34f,
                textColorHex = tx?.textColorHex ?: 0xFFF3F6FA,
                textStrokeColorHex = tx?.strokeColorHex ?: 0xFF000000,
                textStrokeWidthDp = tx?.strokeWidthDp ?: 2.5f,
                textShadowEnabled = tx?.shadowEnabled ?: true,
                textShadowRadiusDp = tx?.shadowRadiusDp ?: 6f,
                textShadowColorHex = tx?.shadowColorHex ?: 0xCC00FFFF,
                textPillEnabled = tx?.backingPillEnabled ?: true,
                textPillColorHex = tx?.backingPillColorHex ?: 0xCC000000,
                textAlignment = tx?.alignment?.name ?: TextAlignment.CENTER.name,
                textLetterSpacingEm = tx?.letterSpacingEm ?: 0.04f,
                updatedAtMs = System.currentTimeMillis(),
            )
        }
    }
}

@Entity(
    tableName = "timeline_markers",
    indices = [Index(value = ["project_id", "timestamp_ms"])],
)
data class TimelineMarkerEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "project_id") val projectId: String,
    @ColumnInfo(name = "timestamp_ms") val timestampMs: Long,
    @ColumnInfo(name = "label") val label: String,
    @ColumnInfo(name = "color_hex") val colorHex: Long,
) {
    fun toDomain(): TimelineMarker = TimelineMarker(
        id = id,
        projectId = projectId,
        timestampMs = timestampMs,
        label = label,
        colorHex = colorHex,
    )

    companion object {
        fun fromDomain(marker: TimelineMarker): TimelineMarkerEntity = TimelineMarkerEntity(
            id = marker.id,
            projectId = marker.projectId,
            timestampMs = marker.timestampMs,
            label = marker.label,
            colorHex = marker.colorHex,
        )
    }
}

@Entity(
    tableName = "frame_snapshots",
    indices = [Index(value = ["project_id", "timestamp_ms"])],
)
data class FrameSnapshotEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "project_id") val projectId: String,
    @ColumnInfo(name = "timestamp_ms") val timestampMs: Long,
    @ColumnInfo(name = "image_uri") val imageUri: String,
    @ColumnInfo(name = "label") val label: String,
    @ColumnInfo(name = "aspect_ratio") val aspectRatio: Float,
    @ColumnInfo(name = "created_at_ms") val createdAtMs: Long,
) {
    fun toDomain(): FrameSnapshot = FrameSnapshot(
        id = id,
        projectId = projectId,
        timestampMs = timestampMs,
        imageUri = imageUri,
        label = label,
        aspectRatio = aspectRatio,
        createdAtMs = createdAtMs,
    )

    companion object {
        fun fromDomain(snap: FrameSnapshot): FrameSnapshotEntity = FrameSnapshotEntity(
            id = snap.id,
            projectId = snap.projectId,
            timestampMs = snap.timestampMs,
            imageUri = snap.imageUri,
            label = snap.label,
            aspectRatio = snap.aspectRatio,
            createdAtMs = snap.createdAtMs,
        )
    }
}

@Entity(tableName = "project_editor_meta")
data class ProjectMetaEntity(
    @PrimaryKey @ColumnInfo(name = "project_id") val projectId: String,
    @ColumnInfo(name = "selected_preset_id") val selectedPresetId: String = "none",
    @ColumnInfo(name = "preset_intensity") val presetIntensity: Float = 1f,
    @ColumnInfo(name = "ripple_mode_enabled") val rippleModeEnabled: Boolean = true,
    @ColumnInfo(name = "loop_in_ms") val loopInMs: Long = 0L,
    @ColumnInfo(name = "loop_out_ms") val loopOutMs: Long = 0L,
    @ColumnInfo(name = "loop_enabled") val loopEnabled: Boolean = false,
    @ColumnInfo(name = "proxy_mode") val proxyMode: String = ProxyMode.AUTO_DRAFT.name,
    @ColumnInfo(name = "last_saved_revision") val lastSavedRevision: Long = 0L,
    @ColumnInfo(name = "last_saved_at_ms") val lastSavedAtMs: Long = 0L,
) {
    fun toDomain(): ProjectEditorMetadata = ProjectEditorMetadata(
        projectId = projectId,
        selectedPresetId = selectedPresetId,
        presetIntensity = presetIntensity,
        rippleModeEnabled = rippleModeEnabled,
        loopRegion = LoopRegion(
            inMs = loopInMs,
            outMs = loopOutMs,
            enabled = loopEnabled,
        ),
        proxyMode = enumValueOrDefault(proxyMode, ProxyMode.AUTO_DRAFT),
        lastSavedRevision = lastSavedRevision,
        lastSavedAtMs = lastSavedAtMs,
    )

    companion object {
        fun fromDomain(meta: ProjectEditorMetadata): ProjectMetaEntity = ProjectMetaEntity(
            projectId = meta.projectId,
            selectedPresetId = meta.selectedPresetId,
            presetIntensity = meta.presetIntensity,
            rippleModeEnabled = meta.rippleModeEnabled,
            loopInMs = meta.loopRegion.inMs,
            loopOutMs = meta.loopRegion.outMs,
            loopEnabled = meta.loopRegion.enabled,
            proxyMode = meta.proxyMode.name,
            lastSavedRevision = meta.lastSavedRevision,
            lastSavedAtMs = meta.lastSavedAtMs,
        )
    }
}

@Entity(tableName = "studio_preferences")
data class StudioPreferencesEntity(
    @PrimaryKey val id: Int = SINGLETON_ID,
    @ColumnInfo(name = "selected_theme_id") val selectedThemeId: String,
    @ColumnInfo(name = "selected_language_tag") val selectedLanguageTag: String,
    @ColumnInfo(name = "daily_reminder_enabled") val dailyReminderEnabled: Boolean = true,
    @ColumnInfo(name = "updated_at_ms") val updatedAtMs: Long = System.currentTimeMillis(),
) {
    companion object {
        const val SINGLETON_ID = 1
    }
}

@Dao
interface ClipDao {

    @Query("SELECT * FROM timeline_clips WHERE project_id = :projectId ORDER BY z_index ASC, start_ms ASC")
    fun observeByProject(projectId: String): Flow<List<ClipEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(clips: List<ClipEntity>)

    @Query("DELETE FROM timeline_clips WHERE project_id = :projectId")
    suspend fun deleteAllForProject(projectId: String)

    @Transaction
    suspend fun replaceProjectClips(projectId: String, clips: List<ClipEntity>) {
        deleteAllForProject(projectId)
        if (clips.isNotEmpty()) {
            upsertAll(clips)
        }
    }

    /**
     * Targeted column update avoids rewriting large metadata/keyframes during preview drag release.
     */
    @Query(
        """
        UPDATE timeline_clips
        SET transform_x = :x,
            transform_y = :y,
            transform_scale = :uniformScale,
            transform_scale_x = :scaleX,
            transform_scale_y = :scaleY,
            transform_aspect_locked = :aspectLocked,
            transform_rotation_deg = :rotationDeg,
            transform_opacity = :opacity,
            updated_at_ms = :updatedAtMs
        WHERE id = :clipId
        """
    )
    suspend fun updateTransform(
        clipId: String,
        x: Float,
        y: Float,
        uniformScale: Float,
        scaleX: Float,
        scaleY: Float,
        aspectLocked: Boolean,
        rotationDeg: Float,
        opacity: Float,
        updatedAtMs: Long = System.currentTimeMillis(),
    )
}

@Dao
interface MarkerDao {
    @Query("SELECT * FROM timeline_markers WHERE project_id = :projectId ORDER BY timestamp_ms ASC")
    fun observeByProject(projectId: String): Flow<List<TimelineMarkerEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(marker: TimelineMarkerEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(markers: List<TimelineMarkerEntity>)

    @Query("DELETE FROM timeline_markers WHERE project_id = :projectId")
    suspend fun deleteAllForProject(projectId: String)

    @Transaction
    suspend fun replaceProjectMarkers(projectId: String, markers: List<TimelineMarkerEntity>) {
        deleteAllForProject(projectId)
        if (markers.isNotEmpty()) {
            upsertAll(markers)
        }
    }

    @Query("DELETE FROM timeline_markers WHERE id = :markerId")
    suspend fun deleteById(markerId: String)
}

@Dao
interface SnapshotDao {
    @Query("SELECT * FROM frame_snapshots WHERE project_id = :projectId ORDER BY timestamp_ms ASC")
    fun observeByProject(projectId: String): Flow<List<FrameSnapshotEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(snapshots: List<FrameSnapshotEntity>)

    @Query("DELETE FROM frame_snapshots WHERE project_id = :projectId")
    suspend fun deleteAllForProject(projectId: String)

    @Transaction
    suspend fun replaceProjectSnapshots(projectId: String, snapshots: List<FrameSnapshotEntity>) {
        deleteAllForProject(projectId)
        if (snapshots.isNotEmpty()) {
            upsertAll(snapshots)
        }
    }
}

@Dao
interface ProjectMetaDao {
    @Query("SELECT * FROM project_editor_meta ORDER BY last_saved_at_ms DESC")
    fun observeAllProjects(): Flow<List<ProjectMetaEntity>>

    @Query("SELECT * FROM project_editor_meta WHERE project_id = :projectId LIMIT 1")
    fun observeByProject(projectId: String): Flow<ProjectMetaEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(meta: ProjectMetaEntity)

    @Query("DELETE FROM project_editor_meta WHERE project_id = :projectId")
    suspend fun deleteByProject(projectId: String)
}

@Dao
interface StudioPreferencesDao {
    @Query("SELECT * FROM studio_preferences WHERE id = 1 LIMIT 1")
    fun observePreferences(): Flow<StudioPreferencesEntity?>

    @Query("SELECT * FROM studio_preferences WHERE id = 1 LIMIT 1")
    suspend fun getPreferencesOnce(): StudioPreferencesEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(prefs: StudioPreferencesEntity)
}

@Database(
    entities = [
        ClipEntity::class,
        TimelineMarkerEntity::class,
        FrameSnapshotEntity::class,
        ProjectMetaEntity::class,
        StudioPreferencesEntity::class,
    ],
    version = 4,
    exportSchema = false,
)
abstract class RornEditorDatabase : RoomDatabase() {
    abstract fun clipDao(): ClipDao
    abstract fun markerDao(): MarkerDao
    abstract fun snapshotDao(): SnapshotDao
    abstract fun projectMetaDao(): ProjectMetaDao
    abstract fun studioPreferencesDao(): StudioPreferencesDao

    companion object {
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transform_scale_x REAL NOT NULL DEFAULT 1.0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transform_scale_y REAL NOT NULL DEFAULT 1.0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transform_aspect_locked INTEGER NOT NULL DEFAULT 1")
                db.execSQL("UPDATE timeline_clips SET transform_scale_x = transform_scale, transform_scale_y = transform_scale")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS timeline_markers (
                        id TEXT NOT NULL PRIMARY KEY,
                        project_id TEXT NOT NULL,
                        timestamp_ms INTEGER NOT NULL,
                        label TEXT NOT NULL,
                        color_hex INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS index_timeline_markers_project_id_timestamp_ms ON timeline_markers (project_id, timestamp_ms)")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS project_editor_meta (
                        project_id TEXT NOT NULL PRIMARY KEY,
                        selected_preset_id TEXT NOT NULL,
                        preset_intensity REAL NOT NULL,
                        ripple_mode_enabled INTEGER NOT NULL,
                        loop_in_ms INTEGER NOT NULL,
                        loop_out_ms INTEGER NOT NULL,
                        loop_enabled INTEGER NOT NULL,
                        last_saved_revision INTEGER NOT NULL,
                        last_saved_at_ms INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
            }
        }

        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN proxy_uri TEXT")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN is_freeze_frame INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN snapshot_uri TEXT")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_type TEXT NOT NULL DEFAULT 'NONE'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_in_style TEXT NOT NULL DEFAULT 'MATCH_MAIN'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_out_style TEXT NOT NULL DEFAULT 'MATCH_MAIN'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_in_ms INTEGER NOT NULL DEFAULT 350")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_hold_ms INTEGER NOT NULL DEFAULT 150")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_out_ms INTEGER NOT NULL DEFAULT 350")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN transition_easing TEXT NOT NULL DEFAULT 'EASE_IN_OUT'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN is_text_layer INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_content TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_font_family TEXT NOT NULL DEFAULT 'CLEAN_SANS'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_size_sp REAL NOT NULL DEFAULT 34.0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_color_hex INTEGER NOT NULL DEFAULT -790790")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_stroke_color_hex INTEGER NOT NULL DEFAULT -16777216")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_stroke_width_dp REAL NOT NULL DEFAULT 2.5")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_shadow_enabled INTEGER NOT NULL DEFAULT 1")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_shadow_radius_dp REAL NOT NULL DEFAULT 6.0")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_shadow_color_hex INTEGER NOT NULL DEFAULT -872349697")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_pill_enabled INTEGER NOT NULL DEFAULT 1")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_pill_color_hex INTEGER NOT NULL DEFAULT -872415232")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_alignment TEXT NOT NULL DEFAULT 'CENTER'")
                db.execSQL("ALTER TABLE timeline_clips ADD COLUMN text_letter_spacing_em REAL NOT NULL DEFAULT 0.04")
                db.execSQL("ALTER TABLE project_editor_meta ADD COLUMN proxy_mode TEXT NOT NULL DEFAULT 'AUTO_DRAFT'")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS frame_snapshots (
                        id TEXT NOT NULL PRIMARY KEY,
                        project_id TEXT NOT NULL,
                        timestamp_ms INTEGER NOT NULL,
                        image_uri TEXT NOT NULL,
                        label TEXT NOT NULL,
                        aspect_ratio REAL NOT NULL,
                        created_at_ms INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS index_frame_snapshots_project_id_timestamp_ms ON frame_snapshots (project_id, timestamp_ms)")
            }
        }

        val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS studio_preferences (
                        id INTEGER NOT NULL PRIMARY KEY,
                        selected_theme_id TEXT NOT NULL,
                        selected_language_tag TEXT NOT NULL,
                        daily_reminder_enabled INTEGER NOT NULL DEFAULT 1,
                        updated_at_ms INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent()
                )
            }
        }

        @Volatile
        private var instance: RornEditorDatabase? = null

        fun getInstance(context: Context): RornEditorDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    RornEditorDatabase::class.java,
                    "rorn_editor.db",
                )
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)
                    .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                    .build()
                    .also { instance = it }
            }
        }
    }
}

private inline fun <reified T : Enum<T>> enumValueOrDefault(raw: String, fallback: T): T {
    return runCatching { enumValueOf<T>(raw) }.getOrDefault(fallback)
}
