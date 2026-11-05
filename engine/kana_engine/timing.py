"""Derive subtitle display times without modifying the acoustic alignment."""
DEFAULT_LEAD_IN_MS = 300


def display_ranges(lines, lead_in_ms=DEFAULT_LEAD_IN_MS):
    if type(lead_in_ms) is not int or not 0 <= lead_in_ms <= 1500:
        raise ValueError('Subtitle lead-in must be an integer from 0 to 1500 ms')
    previous_end = previous_ass_end = 0
    result = []
    for line in lines:
        start, end = line['startUs'], line['endUs']
        if type(start) is not int or type(end) is not int or not 0 <= start < end:
            raise ValueError('Invalid acoustic time range; lead-in cannot repair alignment')
        desired = max(0, start - lead_in_ms * 1000)
        if start < previous_end or (start + 5000) // 10000 < previous_ass_end:
            raise ValueError('Acoustic times overlap; lead-in cannot repair alignment')
        shown = min(start, max(desired, previous_end, previous_ass_end * 10000))
        if shown >= end:
            raise ValueError('Subtitle display range collides with the previous cue')
        ass_start = (shown + 5000) // 10000
        previous_end = max(previous_end, end)
        previous_ass_end = max(previous_ass_end, ass_start + 1, (end + 5000) // 10000)
        result.append({'startUs': shown, 'endUs': end, 'limited': shown > desired})
    return result
