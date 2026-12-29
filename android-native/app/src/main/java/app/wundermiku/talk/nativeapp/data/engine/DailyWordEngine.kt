package app.wundermiku.talk.nativeapp.data.engine

import app.wundermiku.talk.nativeapp.data.model.DailyWordPick
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import java.time.LocalDate
import java.time.Month
import kotlin.math.abs

/**
 * Deterministic daily word picker with 3-layer non-derogatory filtering
 * plus East/West fixed festival Easter eggs.
 */
object DailyWordEngine {
    private val DEROGATORY_SEED = setOf(
        "ugly", "stupid", "idiot", "hate", "cruel", "nasty", "vile", "toxic",
        "filthy", "moron", "pathetic", "worthless", "evil", "greedy", "arrogant",
        "coward", "loser", "spiteful", "bitter", "disgusting", "abysmal", "vulgar"
    )

    private val DEROGATORY_ZH_KEYWORDS = listOf(
        "贬义", "蔑称", "侮辱", "辱骂", "肮脏", "恶毒", "残忍", "卑鄙", "愚蠢", "丑陋", "讨厌", "恶心", "懦夫", "粗俗"
    )

    private val FALLBACK_POOL = listOf(
        DailyWordPick("resilient", "/rɪˈzɪl.jənt/", "adj.", "有韧性的；能迅速恢复的"),
        DailyWordPick("serendipity", "/ˌser.ənˈdɪp.ə.ti/", "n.", "意外发现美好事物的运气"),
        DailyWordPick("luminous", "/ˈluː.mɪ.nəs/", "adj.", "发光的；明亮而柔和的"),
        DailyWordPick("ephemeral", "/ɪˈfem.ər.əl/", "adj.", "转瞬即逝的；短暂的"),
        DailyWordPick("solace", "/ˈsɒl.əs/", "n.", "安慰；慰藉"),
        DailyWordPick("vivid", "/ˈvɪv.ɪd/", "adj.", "生动的；鲜明的")
    )

    fun isNonDerogatory(entry: WordEntry): Boolean {
        val w = entry.word.trim().lowercase()
        if (w.isEmpty() || w.contains(' ') || w.length !in 3..14) return false
        if (!w.all { it in 'a'..'z' || it == '-' }) return false
        if (w in DEROGATORY_SEED) return false
        val zhText = "${entry.translation} ${entry.note} ${entry.senses.joinToString(" ") { it.zh }}"
        if (DEROGATORY_ZH_KEYWORDS.any { zhText.contains(it) }) return false
        return true
    }

    fun festivalEasterEgg(date: LocalDate): DailyWordPick? {
        val m = date.month
        val d = date.dayOfMonth
        return when {
            m == Month.JANUARY && d == 1 ->
                DailyWordPick("renewal", "/rɪˈnjuː.əl/", "n.", "焕新；重新开始", "元旦 · New Year", date.dayOfYear)
            m == Month.FEBRUARY && d == 14 ->
                DailyWordPick("devotion", "/dɪˈvəʊ.ʃən/", "n.", "挚爱；全心投入", "情人节 · Valentine", date.dayOfYear)
            m == Month.JUNE && d == 21 ->
                DailyWordPick("solstice", "/ˈsɒl.stɪs/", "n.", "至日；夏至", "夏至 · Summer Solstice", date.dayOfYear)
            m == Month.OCTOBER && d == 31 ->
                DailyWordPick("lantern", "/ˈlæn.tən/", "n.", "灯笼；提灯", "万圣夜 · Halloween", date.dayOfYear)
            m == Month.DECEMBER && d == 25 ->
                DailyWordPick("hearth", "/hɑːθ/", "n.", "壁炉；温暖之家", "圣诞 · Christmas", date.dayOfYear)
            m == Month.DECEMBER && d == 22 ->
                DailyWordPick("ember", "/ˈem.bər/", "n.", "余烬；微光暖意", "冬至 · Winter Solstice", date.dayOfYear)
            else -> null
        }
    }

    fun pick(date: LocalDate = LocalDate.now(), candidates: List<WordEntry> = emptyList()): DailyWordPick {
        festivalEasterEgg(date)?.let { return it }

        val cleanPool = candidates
            .filter(::isNonDerogatory)
            .sortedBy { it.word.lowercase() }

        val seed = abs(date.year * 372 + date.dayOfYear * 31)
        if (cleanPool.isNotEmpty()) {
            val chosen = cleanPool[seed % cleanPool.size]
            return DailyWordPick(
                word = chosen.word,
                phonetic = chosen.phonetic.ifBlank { "—" },
                pos = chosen.pos.ifBlank { "word" },
                translation = chosen.translation.ifBlank { chosen.short },
                dayOfYear = date.dayOfYear
            )
        }
        return FALLBACK_POOL[seed % FALLBACK_POOL.size].copy(dayOfYear = date.dayOfYear)
    }
}
