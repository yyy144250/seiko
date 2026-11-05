import json
from pathlib import Path

import pytest

from kana_engine.timing import display_ranges


CASES = json.loads((Path(__file__).parent/'fixtures/subtitle-timing.json').read_text())


@pytest.mark.parametrize('case', CASES, ids=lambda case: case['name'])
def test_display_lead_in_matches_preview(case):
    before = json.dumps(case['lines'])
    assert display_ranges(case['lines'], case['leadInMs']) == case['expected']
    assert json.dumps(case['lines']) == before


def test_lead_in_never_repairs_invalid_alignment():
    for lines in ([{'startUs':0,'endUs':0}], [{'startUs':-1,'endUs':100}],
                  [{'startUs':0,'endUs':2000000},{'startUs':1900000,'endUs':3000000}],
                  [{'startUs':1000,'endUs':2000},{'startUs':3000,'endUs':9000}]):
        with pytest.raises(ValueError):
            display_ranges(lines, 300)


@pytest.mark.parametrize('value', [-1, 1501, 0.5, True, '300'])
def test_lead_in_setting_bounds(value):
    with pytest.raises(ValueError):
        display_ranges([], value)
