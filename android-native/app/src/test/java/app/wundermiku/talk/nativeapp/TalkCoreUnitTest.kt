package app.wundermiku.talk.nativeapp

import app.wundermiku.talk.nativeapp.data.engine.DailyWordEngine
import app.wundermiku.talk.nativeapp.data.engine.ParadigmDetector
import app.wundermiku.talk.nativeapp.data.engine.SyncMergeEngine
import app.wundermiku.talk.nativeapp.data.model.Paradigm
import app.wundermiku.talk.nativeapp.data.model.SyncCacheRecordPayload
import app.wundermiku.talk.nativeapp.data.model.SyncSnapshotPayload
import app.wundermiku.talk.nativeapp.data.model.SyncWordbookStorePayload
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import app.wundermiku.talk.nativeapp.data.model.Wordbook
import app.wundermiku.talk.nativeapp.data.model.WordbookItem
import app.wundermiku.talk.nativeapp.ui.theme.WordbookSwipePhysics
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import kotlin.math.abs

class TalkCoreUnitTest {
    @Test
    fun paradigmDetectorClassifiesWordsChunksSentencesAndReverse() {
        assertEquals(Paradigm.WORD, ParadigmDetector.detect("serendipity"))
        assertEquals(Paradigm.CHUNK, ParadigmDetector.detect("take off"))
        assertEquals(Paradigm.CHUNK, ParadigmDetector.detect("by and large"))
        assertEquals(Paradigm.SENTENCE, ParadigmDetector.detect("Hope is not a prediction."))
        assertEquals(Paradigm.REVERSE, ParadigmDetector.detect("怎么礼貌地拒绝"))
        assertEquals("chunk:take-off", ParadigmDetector.normalizeKey("take off", Paradigm.CHUNK))
    }

    @Test
    fun dailyWordFiltersDerogatoryAndTriggersFestivalEasterEggs() {
        val candidates = listOf(
            WordEntry(word = "cruel", translation = "残忍的"),
            WordEntry(word = "vulgar", translation = "粗俗的，贬义词"),
            WordEntry(word = "luminous", translation = "发光的；明亮而柔和的")
        )
        assertFalse(DailyWordEngine.isNonDerogatory(candidates[0]))
        assertFalse(DailyWordEngine.isNonDerogatory(candidates[1]))
        assertTrue(DailyWordEngine.isNonDerogatory(candidates[2]))

        val regular = DailyWordEngine.pick(LocalDate.of(2026, 3, 12), candidates)
        assertEquals("luminous", regular.word)

        val xmas = DailyWordEngine.pick(LocalDate.of(2026, 12, 25), candidates)
        assertEquals("hearth", xmas.word)
        assertNotNull(xmas.festivalBadge)
    }

    @Test
    fun swipePhysicsAppliesNonLinearResistanceAndRubberBandCap() {
        val edge = WordbookSwipePhysics.dampedOffset(-800f, hasNeighbor = false)
        assertTrue(abs(edge) < WordbookSwipePhysics.MAX_EDGE_RESIST_PX)
        assertTrue(edge < 0f)

        assertEquals(1, WordbookSwipePhysics.resolveSwipe(-220f, 0f, hasPrev = true, hasNext = true))
        assertEquals(0, WordbookSwipePhysics.resolveSwipe(-220f, 0f, hasPrev = true, hasNext = false))
        assertEquals(-1, WordbookSwipePhysics.resolveSwipe(70f, 900f, hasPrev = true, hasNext = true))
        assertEquals(0, WordbookSwipePhysics.resolveSwipe(-60f, -100f, hasPrev = true, hasNext = true))
    }

    @Test
    fun syncMergeEnginePromotesSpecializedShelfAndUpgradesCacheDetail() {
        val local = SyncSnapshotPayload(
            wordbooks = SyncWordbookStorePayload(
                books = listOf(
                    Wordbook("dense-stacks", "密集书库", system = true, items = listOf(
                        WordbookItem("subsidy", "dense-stacks", addedAt = 100, updatedAt = 100),
                        WordbookItem("obsolete", "dense-stacks", addedAt = 100, updatedAt = 100)
                    ))
                )
            ),
            wordCache = listOf(
                SyncCacheRecordPayload("serendipity", at = 100, detail = "fast", schema = 3, data = WordEntry(word = "serendipity", translation = "v1"))
            )
        )
        val remote = SyncSnapshotPayload(
            wordbooks = SyncWordbookStorePayload(
                books = listOf(
                    Wordbook("tax:econ", "Economy", items = listOf(
                        WordbookItem("subsidy", "tax:econ", addedAt = 100, updatedAt = 200),
                        WordbookItem("tariff", "tax:econ", addedAt = 200, updatedAt = 200)
                    ))
                ),
                deletedTerms = mapOf("obsolete" to 300L)
            ),
            wordCache = listOf(
                SyncCacheRecordPayload("serendipity", at = 150, detail = "deep", schema = 3, data = WordEntry(word = "serendipity", translation = "v2"))
            )
        )

        val merged = SyncMergeEngine.mergeSnapshots(local, remote)
        val econ = merged.wordbooks.books.first { it.id == "tax:econ" }
        assertEquals(listOf("subsidy", "tariff"), econ.items.map { it.term })
        val dense = merged.wordbooks.books.first { it.id == "dense-stacks" }
        assertTrue(dense.items.isEmpty())
        assertEquals("deep", merged.wordCache.first().detail)
        assertEquals("v2", merged.wordCache.first().data?.translation)
    }
}
