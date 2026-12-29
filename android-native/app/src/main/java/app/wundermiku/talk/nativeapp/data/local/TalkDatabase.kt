package app.wundermiku.talk.nativeapp.data.local

import android.content.Context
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
import kotlinx.coroutines.flow.Flow

@Entity(
    tableName = "word_cache",
    indices = [Index(value = ["updatedAt"])]
)
data class WordCacheEntity(
    @PrimaryKey val cacheKey: String,
    val word: String,
    val kind: String,
    val phonetic: String,
    val translation: String,
    val payloadJson: String,
    val detail: String = "standard",
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "wordbook_items",
    indices = [Index(value = ["bookId"]), Index(value = ["updatedAt"])]
)
data class WordbookItemEntity(
    @PrimaryKey val termKey: String,
    val term: String,
    val bookId: String,
    val gloss: String,
    val addedAt: Long,
    val updatedAt: Long
)

@Entity(
    tableName = "history_entries",
    indices = [Index(value = ["at"])]
)
data class HistoryEntity(
    @PrimaryKey val queryKey: String,
    val query: String,
    val kind: String,
    val at: Long
)

@Dao
interface TalkDao {
    @Query("SELECT * FROM word_cache WHERE cacheKey = :key LIMIT 1")
    suspend fun getWord(key: String): WordCacheEntity?

    @Query("SELECT * FROM word_cache ORDER BY updatedAt DESC")
    fun observeAllWords(): Flow<List<WordCacheEntity>>

    @Query("SELECT * FROM word_cache ORDER BY updatedAt DESC")
    suspend fun getAllWords(): List<WordCacheEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWord(entity: WordCacheEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWords(entities: List<WordCacheEntity>)

    @Query("SELECT * FROM wordbook_items ORDER BY updatedAt DESC")
    fun observeWordbookItems(): Flow<List<WordbookItemEntity>>

    @Query("SELECT * FROM wordbook_items ORDER BY updatedAt DESC")
    suspend fun getWordbookItems(): List<WordbookItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWordbookItem(item: WordbookItemEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWordbookItems(items: List<WordbookItemEntity>)

    @Query("DELETE FROM wordbook_items WHERE termKey = :termKey")
    suspend fun deleteWordbookItem(termKey: String)

    @Query("SELECT * FROM history_entries ORDER BY at DESC LIMIT 18")
    fun observeRecentHistory(): Flow<List<HistoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertHistory(entry: HistoryEntity)

    @Query("SELECT COUNT(*) FROM word_cache")
    suspend fun wordCount(): Int
}

@Database(
    entities = [WordCacheEntity::class, WordbookItemEntity::class, HistoryEntity::class],
    version = 1,
    exportSchema = false
)
abstract class TalkDatabase : RoomDatabase() {
    abstract fun talkDao(): TalkDao

    companion object {
        @Volatile
        private var INSTANCE: TalkDatabase? = null

        fun get(context: Context): TalkDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    TalkDatabase::class.java,
                    "talk_native.db"
                )
                    // WAL mode allows concurrent Compose Flow reads while sync/LLM writes occur off the UI thread.
                    .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
