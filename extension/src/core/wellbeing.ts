// Bedtime and long-day heuristics (UX decision log rows 10–11). Pure: the caller
// passes the local minute of the day.
import type { Minutes } from './session';

const DAY = 24 * 60;
/** From this long before bedtime, sessions default to 25 min and suggest planning tomorrow. */
export const BEDTIME_LEAD_MIN = 60;
/** Bedtime mode lasts until this long after bedtime (covers late nights, not the next morning). */
export const BEDTIME_TAIL_MIN = 5 * 60;
/** One suggestion per day to rest after this much session time. */
export const LONG_DAY_MS = 4 * 60 * 60_000;

/** "23:00" → 1380. Throws on anything else. */
export function parseClock(hhmm: string): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) throw new RangeError(`Invalid time: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** True from an hour before bedtime until five hours after it, across midnight. */
export function nearBedtime(minuteOfDay: number, bedtime: string | null): boolean {
  if (!bedtime) return false;
  const sinceWindowStart = (((minuteOfDay - parseClock(bedtime) + BEDTIME_LEAD_MIN) % DAY) + DAY) % DAY;
  return sinceWindowStart < BEDTIME_LEAD_MIN + BEDTIME_TAIL_MIN;
}

/** The length the start form pre-selects. */
export function suggestedMinutes(remembered: Minutes, minuteOfDay: number, bedtime: string | null): Minutes {
  return nearBedtime(minuteOfDay, bedtime) ? 25 : remembered;
}

export function suggestRestToday(todaySessionMs: number, alreadyShownToday: boolean, enabled: boolean): boolean {
  return enabled && !alreadyShownToday && todaySessionMs >= LONG_DAY_MS;
}
