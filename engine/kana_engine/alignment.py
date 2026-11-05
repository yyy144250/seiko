"""Validate and map aligner output without hiding missing or mismatched lines."""
import math
import unicodedata

from .errors import EngineError


def _canonical(text):
    return "".join(unicodedata.normalize("NFC", text).split())


def map_aligned_lines(lines, segments, duration_us):
    if len(lines) != len(segments):
        raise EngineError("ALIGNMENT_INCOMPLETE", "Aligner did not preserve every input line")
    result = []
    previous_end = 0
    for index, (line, segment) in enumerate(zip(lines, segments, strict=True)):
        if _canonical(line["surface"]) != _canonical(segment["text"]):
            raise EngineError("SOURCE_MISMATCH", f"Aligned text differs at line {index + 1}")
        start, end = segment["start"], segment["end"]
        if not all(isinstance(t, (int, float)) and math.isfinite(t) for t in (start, end)):
            raise EngineError("ALIGNMENT_INCOMPLETE", "Non-finite aligner timestamp")
        start_us, end_us = round(start * 1e6), round(end * 1e6)
        issues = ["alignment-needs-review"]
        if not 0 <= start_us < end_us <= duration_us:
            issues.append("invalid-time-range")
        if start_us < previous_end:
            issues.append("overlapping-time-range")
        words = segment.get("words", [])
        if any(word["end"] <= word["start"] for word in words):
            issues.append("zero-duration-token")
        if end_us - start_us > 20_000_000:
            issues.append("long-line-review")
        result.append({"id": line.get("id", f"line-{index}"), "surface": line["surface"],
                       "startUs": start_us, "endUs": end_us, "confirmed": False,
                       "source": "alignment", "issues": issues})
        previous_end = max(previous_end, end_us)
    return result
