// Study/work sessions as a pure state machine. The caller passes `now` (epoch ms)
// and applies the returned events (notifications, alarms). Evidence behind the
// numbers: UX decision log rows 3–9 (blocks of 25/50 min, breaks of a fifth,
// a longer break after four blocks, a stand-up prompt after 90 minutes).
import { z } from 'zod';

const MIN = 60_000;

export const Minutes = z.union([z.literal(25), z.literal(50), z.null()]);
export type Minutes = z.output<typeof Minutes>;

export const IfDrift = z.enum(['close_tab', 'park', 'break_early']);
export type IfDrift = z.output<typeof IfDrift>;

export const Outcome = z.enum(['done', 'partly', 'not_today']);
export type Outcome = z.output<typeof Outcome>;

/** focus: a block is running. break: resting. ready: the break is over, the next block starts on a tap. */
export const Phase = z.enum(['focus', 'break', 'ready']);
export type Phase = z.output<typeof Phase>;

/** Where attention was during focus: a Chrome window in front, another app in front, or idle/locked. */
export const Presence = z.enum(['browser', 'outside', 'away']);
export type Presence = z.output<typeof Presence>;

export const StartInput = z.strictObject({
  nextStep: z.string().trim().min(1).max(140),
  minutes: Minutes,
  ifDrift: IfDrift.nullable().default(null),
  strict: z.boolean().default(false),
  topic: z.string().trim().max(140).nullable().default(null),
});
export type StartInput = z.input<typeof StartInput>;

export const Session = z.strictObject({
  id: z.string(),
  next_step: z.string(),
  topic: z.string().nullable(),
  minutes: Minutes,
  if_drift: IfDrift.nullable(),
  strict: z.boolean(),
  started_at_ms: z.number(),
  phase: Phase,
  phase_started_at_ms: z.number(),
  /** Length of the current break in minutes (0 outside a break). */
  break_minutes: z.number(),
  blocks_done: z.number(),
  breaks_taken: z.number(),
  /** Start of the current stretch without a real (≥5 min) rest, for the stand-up prompt. */
  rested_at_ms: z.number(),
  presence: Presence,
  presence_since_ms: z.number(),
  /** Focus-phase time by presence. */
  browser_ms: z.number(),
  outside_ms: z.number(),
  away_ms: z.number(),
  /** One-shot prompts already shown in the current block (or session, for standup). */
  wrapup_shown: z.boolean(),
  break_suggested: z.boolean(),
  standup_shown: z.boolean(),
  ended_at_ms: z.number().nullable(),
  outcome: Outcome.nullable(),
});
export type Session = z.output<typeof Session>;

export type SessionEvent =
  /** Two minutes before a timed block ends: a quiet wrap-up prompt. */
  | { type: 'wrapup' }
  /** A timed block finished; a break of `minutes` has started. */
  | { type: 'block_end'; minutes: number }
  /** Open-length session reached 50 min: suggest a break of `minutes`. */
  | { type: 'suggest_break'; minutes: number }
  /** The break is over. `started` is true when the next block began on its own. */
  | { type: 'break_end'; started: boolean }
  /** 90 minutes without a real rest. */
  | { type: 'standup' };

export const WRAPUP_BEFORE_MS = 2 * MIN;
export const OPEN_SUGGEST_AT_MS = 50 * MIN;
export const STANDUP_AFTER_MS = 90 * MIN;
/** A break or an away stretch at least this long resets the stand-up clock. */
export const REST_MS = 5 * MIN;

export function startSession(id: string, input: StartInput, now: number): Session {
  const data = StartInput.parse(input);
  return {
    id,
    next_step: data.nextStep,
    topic: data.topic || null,
    minutes: data.minutes,
    if_drift: data.ifDrift,
    strict: data.strict,
    started_at_ms: now,
    phase: 'focus',
    phase_started_at_ms: now,
    break_minutes: 0,
    blocks_done: 0,
    breaks_taken: 0,
    rested_at_ms: now,
    presence: 'browser',
    presence_since_ms: now,
    browser_ms: 0,
    outside_ms: 0,
    away_ms: 0,
    wrapup_shown: false,
    break_suggested: false,
    standup_shown: false,
    ended_at_ms: null,
    outcome: null,
  };
}

/**
 * Break length after the block that just finished. A fifth of the work (5 after 25,
 * 10 after 50), longer after every fourth block, at most 20.
 */
export function breakMinutesAfter(minutes: Minutes, blocksDone: number, workedMs: number): number {
  const long = blocksDone > 0 && blocksDone % 4 === 0;
  if (minutes === 25) return long ? 15 : 5;
  if (minutes === 50) return long ? 20 : 10;
  return long ? 15 : Math.min(15, Math.max(5, Math.round(workedMs / MIN / 5)));
}

/** When the current timed block ends, or null (open length, or not in focus). */
export function blockEndsAt(s: Session): number | null {
  if (s.phase !== 'focus' || s.minutes === null) return null;
  return s.phase_started_at_ms + s.minutes * MIN;
}

/** Add the time since the last presence change to its bucket (focus phase only). */
function flush(s: Session, now: number): Session {
  const elapsed = Math.max(0, now - s.presence_since_ms);
  const next = { ...s, presence_since_ms: now };
  if (s.phase !== 'focus' || elapsed === 0) return next;
  if (s.presence === 'browser') next.browser_ms += elapsed;
  else if (s.presence === 'outside') next.outside_ms += elapsed;
  else next.away_ms += elapsed;
  return next;
}

/** Record that attention moved (window focus or idle state changed). */
export function setPresence(s: Session, presence: Presence, now: number): Session {
  if (s.presence === presence) return s;
  const next = flush(s, now);
  // Coming back from a long idle stretch counts as a rest.
  if (s.presence === 'away' && now - s.presence_since_ms >= REST_MS) next.rested_at_ms = now;
  return { ...next, presence };
}

/** Begin a break now (block ended, or the user chose to). */
export function beginBreak(s: Session, now: number, minutes?: number): Session {
  if (s.phase !== 'focus') return s;
  const flushed = flush(s, now);
  const blocksDone = s.blocks_done + 1;
  const worked = now - s.phase_started_at_ms;
  return {
    ...flushed,
    phase: 'break',
    phase_started_at_ms: now,
    blocks_done: blocksDone,
    break_minutes: minutes ?? breakMinutesAfter(s.minutes, blocksDone, worked),
  };
}

/** Start the next focus block (after a break, or skipping the rest of one). */
export function beginBlock(s: Session, now: number): Session {
  if (s.phase === 'focus') return s;
  const rested = now - s.phase_started_at_ms >= REST_MS;
  return {
    ...s,
    phase: 'focus',
    phase_started_at_ms: now,
    presence_since_ms: now,
    break_minutes: 0,
    breaks_taken: s.breaks_taken + 1,
    rested_at_ms: rested ? now : s.rested_at_ms,
    wrapup_shown: false,
    break_suggested: false,
    standup_shown: rested ? false : s.standup_shown,
  };
}

/** Timed block ends and break ends. Loops because the worker may have slept through several. */
function applyTransitions(start: Session, now: number, autoStart: boolean, events: SessionEvent[]): Session {
  let s = start;
  for (let guard = 0; guard < 8; guard += 1) {
    const ends = blockEndsAt(s);
    if (ends !== null && now >= ends) {
      s = beginBreak(s, ends);
      events.push({ type: 'block_end', minutes: s.break_minutes });
      continue;
    }
    const breakEnds = s.phase_started_at_ms + s.break_minutes * MIN;
    if (s.phase !== 'break' || now < breakEnds) return s;
    if (!autoStart) {
      events.push({ type: 'break_end', started: false });
      return { ...s, phase: 'ready', phase_started_at_ms: breakEnds };
    }
    s = beginBlock(s, breakEnds);
    events.push({ type: 'break_end', started: true });
  }
  return s;
}

/** One-shot prompts during a block: wrap-up, open-length break suggestion, stand-up. */
function applyPrompts(start: Session, now: number, events: SessionEvent[]): Session {
  if (start.phase !== 'focus') return start;
  const s = { ...start };
  const ends = blockEndsAt(s);
  if (ends !== null && !s.wrapup_shown && now >= ends - WRAPUP_BEFORE_MS) {
    s.wrapup_shown = true;
    events.push({ type: 'wrapup' });
  }
  const worked = now - s.phase_started_at_ms;
  if (s.minutes === null && !s.break_suggested && worked >= OPEN_SUGGEST_AT_MS) {
    s.break_suggested = true;
    events.push({ type: 'suggest_break', minutes: breakMinutesAfter(null, s.blocks_done + 1, worked) });
  }
  if (!s.standup_shown && now - s.rested_at_ms >= STANDUP_AFTER_MS) {
    s.standup_shown = true;
    events.push({ type: 'standup' });
  }
  return s;
}

/**
 * Apply everything due at `now`: timed block ends, break ends and one-shot prompts.
 * Idempotent: calling it again at the same time returns no new events.
 */
export function advance(
  session: Session,
  now: number,
  opts: { autoStartNextBlock: boolean },
): { session: Session; events: SessionEvent[] } {
  const events: SessionEvent[] = [];
  if (session.ended_at_ms !== null) return { session, events };
  const moved = applyTransitions(session, now, opts.autoStartNextBlock, events);
  return { session: applyPrompts(moved, now, events), events };
}

/** The earliest time `advance` could return something new, for a single alarm. */
export function nextWakeAt(s: Session): number | null {
  if (s.ended_at_ms !== null) return null;
  if (s.phase === 'break') return s.phase_started_at_ms + s.break_minutes * MIN;
  if (s.phase !== 'focus') return null;
  const times: number[] = [];
  const ends = blockEndsAt(s);
  if (ends !== null) times.push(s.wrapup_shown ? ends : ends - WRAPUP_BEFORE_MS);
  if (s.minutes === null && !s.break_suggested) times.push(s.phase_started_at_ms + OPEN_SUGGEST_AT_MS);
  if (!s.standup_shown) times.push(s.rested_at_ms + STANDUP_AFTER_MS);
  return times.length ? Math.min(...times) : null;
}

/** `outcome` is null when the session ended without an answer (e.g. Chrome was closed for hours). */
export function endSession(s: Session, outcome: Outcome | null, now: number): Session {
  if (s.ended_at_ms !== null) return s;
  return { ...flush(s, now), ended_at_ms: now, outcome };
}

/**
 * Focus time for display and insights. `outsideCountsAsFocus` adds the time another
 * app was in front; away (idle or locked) never counts.
 */
export function focusMs(s: Session, now: number, outsideCountsAsFocus: boolean): number {
  const live = s.ended_at_ms === null ? flush(s, now) : s;
  return live.browser_ms + (outsideCountsAsFocus ? live.outside_ms : 0);
}

/** What nudges may assume: on-task context exists only while a block runs. */
export function isFocusing(s: Session | null): s is Session {
  return !!s && s.ended_at_ms === null && s.phase === 'focus';
}
