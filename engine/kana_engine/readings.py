"""Local dictionary proposals; never mutate accepted readings."""
import unicodedata

import regex


def hiragana(text):
    return "".join(chr(ord(c)-0x60) if "ァ" <= c <= "ヶ" else c for c in text)


def propose(surface):
    from fugashi import Tagger
    if unicodedata.normalize("NFC", surface) != surface:
        raise ValueError("NFC text required")
    result, position = [], 0
    for word in Tagger()(surface):
        start = surface.find(word.surface, position)
        if start < 0: raise ValueError("Tokenizer mapping failed")
        end = start + len(word.surface); position = end
        if not regex.search(r"\p{Han}", word.surface): continue
        kana = getattr(word.feature, "kana", None)
        if not kana or kana == "*": continue
        reading = hiragana(kana)
        base = word.surface
        # Remove only identical hiragana prefixes/suffixes; do not invent a
        # character-by-character mapping for compound kanji.
        while base and reading and base[0] == reading[0] and regex.fullmatch(r"\p{Hiragana}", base[0]):
            base = base[1:]; reading = reading[1:]; start += 1
        while base and reading and base[-1] == reading[-1] and regex.fullmatch(r"\p{Hiragana}", base[-1]):
            base = base[:-1]; reading = reading[:-1]; end -= 1
        if reading:
            result.append({"start": start, "end": end, "reading": reading, "confirmed": False, "locked": False, "provider": "fugashi-unidic-lite"})
    return result
