export const DEFAULT_LEAD_IN_MS = 300;
export function leadInMs(value) {
  if (value === undefined) return DEFAULT_LEAD_IN_MS;
  if (!Number.isInteger(value) || value < 0 || value > 1500) throw new Error('字幕提前量须为 0–1500 毫秒的整数');
  return value;
}

// Acoustic times remain immutable. Only the derived display start moves.
// Keep previous ends intact and avoid collisions at ASS centisecond precision.
export function displayRanges(lines, setting) {
  const lead = leadInMs(setting) * 1000;
  let previousEnd = 0, previousAssEnd = 0;
  return lines.map(line => {
    const {startUs, endUs} = line;
    if (!Number.isSafeInteger(startUs) || !Number.isSafeInteger(endUs) || startUs < 0 || startUs >= endUs)
      return {startUs, endUs, limited: false};
    const desired = Math.max(0, startUs - lead);
    const start = Math.min(startUs, Math.max(desired, previousEnd, previousAssEnd * 10000));
    const assStart = Math.floor((start + 5000) / 10000);
    previousEnd = Math.max(previousEnd, endUs);
    previousAssEnd = Math.max(previousAssEnd, assStart + 1, Math.floor((endUs + 5000) / 10000));
    return {startUs: start, endUs, limited: start > desired};
  });
}
