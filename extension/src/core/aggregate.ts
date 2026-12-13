// Numbers for the Insights page, from finished sessions and visits. Pure: the
// caller passes local day boundaries (no Date here). Wins first (minutes, steps,
// breaks); focus share and labels sit behind Details (UX decision log rows 12–14).
import type { Classification } from './contracts';
import { hourFromIso } from './py';
import { matchRule, type Rule } from './rules';
import { focusMs, type Session } from './session';

export interface DayFocus {
  /** Local midnight that starts the day. */
  start_ms: number;
  browser_ms: number;
  outside_ms: number;
  sessions: number;
}

export interface VisitLike {
  domain: string | null;
  title: string;
  timestamp: string;
  started_at_ms: number;
  duration_seconds: number;
  classification: Classification;
  session_id?: string | null;
}

/** Index of the day containing `ms`, given ascending local midnights; -1 if outside. */
function dayIndex(dayStarts: readonly number[], dayEnd: number, ms: number): number {
  if (ms < (dayStarts[0] ?? Infinity) || ms >= dayEnd) return -1;
  let i = dayStarts.length - 1;
  while (i > 0 && ms < (dayStarts[i] ?? 0)) i -= 1;
  return i;
}

/** Focus per day, by the day each session started. `dayEnd` closes the last day. */
export function dailyFocus(sessions: readonly Session[], dayStarts: readonly number[], dayEnd: number): DayFocus[] {
  const days = dayStarts.map((start_ms) => ({ start_ms, browser_ms: 0, outside_ms: 0, sessions: 0 }));
  for (const s of sessions) {
    const day = days[dayIndex(dayStarts, dayEnd, s.started_at_ms)];
    if (!day) continue;
    day.browser_ms += s.browser_ms;
    day.outside_ms += s.outside_ms;
    day.sessions += 1;
  }
  return days;
}

export interface WeekSummary {
  focus_ms: number;
  sessions: number;
  focus_days: number;
  /** Index into the days of the day with the most focus, or -1. */
  longest_day: number;
  done: number;
  partly: number;
  not_today: number;
  breaks: number;
}

export function summarizeWeek(sessions: readonly Session[], days: readonly DayFocus[], outsideCounts: boolean): WeekSummary {
  const total = (d: DayFocus) => d.browser_ms + (outsideCounts ? d.outside_ms : 0);
  let longest = -1;
  days.forEach((d, i) => {
    if (total(d) > 0 && (longest < 0 || total(d) > total(days[longest]!))) longest = i;
  });
  const count = (o: Session['outcome']) => sessions.filter((s) => s.outcome === o).length;
  return {
    focus_ms: sessions.reduce((sum, s) => sum + focusMs(s, s.ended_at_ms ?? 0, outsideCounts), 0),
    sessions: sessions.length,
    focus_days: days.filter((d) => d.sessions > 0).length,
    longest_day: longest,
    done: count('done'),
    partly: count('partly'),
    not_today: count('not_today'),
    breaks: sessions.reduce((sum, s) => sum + s.breaks_taken, 0),
  };
}

/** The label to show for a visit now: the user's rule if one matches, else what was stored. */
export function currentLabel(visit: VisitLike, rules: readonly Rule[]): { label: Classification; byRule: boolean } {
  const rule = matchRule(rules, visit.domain, visit.title);
  return rule ? { label: rule.label, byRule: true } : { label: visit.classification, byRule: false };
}

/** Seconds on study pages during sessions, by local hour (0–23). */
export function studyByHour(visits: readonly VisitLike[], rules: readonly Rule[]): number[] {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const v of visits) {
    if (!v.session_id || currentLabel(v, rules).label !== 'study') continue;
    const h = hourFromIso(v.timestamp);
    if (h !== null && h >= 0 && h < 24) hours[h]! += v.duration_seconds;
  }
  return hours;
}

/** Start hour of the best `width`-hour window, or null when there is no data. */
export function bestWindow(hours: readonly number[], width = 2): number | null {
  let best: number | null = null;
  let bestSum = 0;
  for (let h = 0; h + width <= hours.length; h += 1) {
    const sum = hours.slice(h, h + width).reduce((a, b) => a + b, 0);
    if (sum > bestSum) {
      best = h;
      bestSum = sum;
    }
  }
  return best;
}

/** Share of in-session browsing time spent on study pages (0–1), or null without data. */
export function focusShare(visits: readonly VisitLike[], rules: readonly Rule[]): number | null {
  let study = 0;
  let total = 0;
  for (const v of visits) {
    if (!v.session_id) continue;
    total += v.duration_seconds;
    if (currentLabel(v, rules).label === 'study') study += v.duration_seconds;
  }
  return total > 0 ? study / total : null;
}
