import pytest

from kana_engine.alignment import map_aligned_lines
from kana_engine.errors import EngineError


def test_repeated_lines_keep_identity_and_zero_duration_is_visible():
    lines = [{"id": "a", "surface": "今日は晴れ"}, {"id": "b", "surface": "今日は晴れ"}]
    segments = [{"text": "今日は晴れ", "start": 1, "end": 2},
                {"text": "今日は晴れ", "start": 5, "end": 5, "words": [{"start": 5, "end": 5}]}]
    result = map_aligned_lines(lines, segments, 10_000_000)
    assert [r["id"] for r in result] == ["a", "b"]
    assert "zero-duration-token" in result[1]["issues"]
    assert "invalid-time-range" in result[1]["issues"]
    assert all(not r["confirmed"] for r in result)


def test_aligner_dropped_or_changed_text_is_rejected():
    lines = [{"id": "a", "surface": "今日は晴れ"}]
    for segments in ([], [{"text": "明日は雨", "start": 0, "end": 1}]):
        with pytest.raises(EngineError):
            map_aligned_lines(lines, segments, 10_000_000)


def test_overlap_not_silently_repaired():
    lines = [{"id": "a", "surface": "晴れ"}, {"id": "b", "surface": "雨"}]
    result = map_aligned_lines(lines, [{"text": "晴れ", "start": 1, "end": 3}, {"text": "雨", "start": 2, "end": 4}], 10_000_000)
    assert result[1]["startUs"] == 2_000_000
    assert "overlapping-time-range" in result[1]["issues"]
