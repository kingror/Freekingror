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
import com.rorn.editor.domain.model.LoopRegion
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
import com.rorn.editor.domain.model.ProjectEditorMetadata
import com.rorn.editor.domain.model.TimelineMarker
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
    )

    companion object {
        fun fromDomain(projectId: String, spec: PreviewLayerSpec): ClipEntity = ClipEntity(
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
            updatedAtMs = System.currentTimeMillis(),
        )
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

@Entity(tableName = "project_editor_meta")
data class ProjectMetaEntity(
    @PrimaryKey @ColumnInfo(name = "project_id") val projectId: String,
    @ColumnInfo(name = "selected_preset_id") val selectedPresetId: String = "none",
    @ColumnInfo(name = "preset_intensity") val presetIntensity: Float = 1f,
    @ColumnInfo(name = "ripple_mode_enabled") val rippleModeEnabled: Boolean = true,
    @ColumnInfo(name = "loop_in_ms") val loopInMs: Long = 0L,
    @ColumnInfo(name = "loop_out_ms") val loopOutMs: Long = 0L,
    @ColumnInfo(name = "loop_enabled") val loopEnabled: Boolean = false,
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
            lastSavedRevision = meta.lastSavedRevision,
            lastSavedAtMs = meta.lastSavedAtMs,
        )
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

    @Query("DELETE FROM timeline_markers WHERE id = :markerId")
    suspend fun deleteById(markerId: String)
}

@Dao
interface ProjectMetaDao {
    @Query("SELECT * FROM project_editor_meta WHERE project_id = :projectId LIMIT 1")
    fun observeByProject(projectId: String): Flow<ProjectMetaEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(meta: ProjectMetaEntity)
}

@Database(
    entities = [
        ClipEntity::class,
        TimelineMarkerEntity::class,
        ProjectMetaEntity::class,
    ],
    version = 2,
    exportSchema = true,
)
abstract class RornEditorDatabase : RoomDatabase() {
    abstract fun clipDao(): ClipDao
    abstract fun markerDao(): MarkerDao
    abstract fun projectMetaDao(): ProjectMetaDao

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

        @Volatile
        private var instance: RornEditorDatabase? = null

        fun getInstance(context: Context): RornEditorDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    RornEditorDatabase::class.java,
                    "rorn_editor.db",
                )
                    .addMigrations(MIGRATION_1_2)
                    .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                    .build()
                    .also { instance = it }
            }
        }
    }
}
