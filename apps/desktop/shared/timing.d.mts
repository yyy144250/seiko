export const DEFAULT_LEAD_IN_MS: number;
export function leadInMs(value?: number): number;
export function displayRanges(lines: {startUs:number|null;endUs:number|null}[], setting?:number): {startUs:number|null;endUs:number|null;limited:boolean}[];
