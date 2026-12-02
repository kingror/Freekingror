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
import com.rorn.editor.domain.model.NormalizedTransform
import com.rorn.editor.domain.model.PreviewLayerSpec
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
            scale = transformScale,
            rotationDeg = transformRotationDeg,
            opacity = transformOpacity,
        ),
    )
}

@Dao
interface ClipDao {

    @Query("SELECT * FROM timeline_clips WHERE project_id = :projectId ORDER BY z_index ASC")
    fun observeByProject(projectId: String): Flow<List<ClipEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(clips: List<ClipEntity>)

    /**
     * Targeted column update avoids rewriting large metadata/keyframes during preview drag release.
     */
    @Query(
        """
        UPDATE timeline_clips
        SET transform_x = :x,
            transform_y = :y,
            transform_scale = :scale,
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
        scale: Float,
        rotationDeg: Float,
        opacity: Float,
        updatedAtMs: Long = System.currentTimeMillis(),
    )
}

@Database(
    entities = [ClipEntity::class],
    version = 1,
    exportSchema = true,
)
abstract class RornEditorDatabase : RoomDatabase() {
    abstract fun clipDao(): ClipDao

    companion object {
        @Volatile
        private var instance: RornEditorDatabase? = null

        fun getInstance(context: Context): RornEditorDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    RornEditorDatabase::class.java,
                    "rorn_editor.db",
                )
                    .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                    .build()
                    .also { instance = it }
            }
        }
    }
}
