package app.wundermiku.talk.nativeapp.data.engine

import app.wundermiku.talk.nativeapp.data.model.Paradigm

object ParadigmDetector {
    private val CJK_REGEX = Regex("[\\u3400-\\u9fff]")
    private val SENTENCE_PUNCT_REGEX = Regex("[.!?;:]")

    fun detect(rawInput: String): Paradigm {
        val text = rawInput.trim().replace(Regex("\\s+"), " ")
        if (text.isEmpty()) return Paradigm.WORD
        if (CJK_REGEX.containsMatchIn(text)) return Paradigm.REVERSE
        val words = text.split(' ').filter { it.isNotBlank() }
        if (words.size == 1 && !SENTENCE_PUNCT_REGEX.containsMatchIn(text)) {
            return Paradigm.WORD
        }
        if (words.size in 2..5 && !SENTENCE_PUNCT_REGEX.containsMatchIn(text)) {
            return Paradigm.CHUNK
        }
        return Paradigm.SENTENCE
    }

    fun normalizeKey(raw: String, paradigm: Paradigm = detect(raw)): String {
        val clean = raw.trim().replace(Regex("\\s+"), " ").lowercase()
        return if (paradigm == Paradigm.CHUNK) {
            "chunk:${clean.replace(' ', '-')}"
        } else {
            clean
        }
    }
}
