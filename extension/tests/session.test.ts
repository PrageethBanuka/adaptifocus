import { describe, expect, it } from 'vitest';
import {
  advance,
  beginBlock,
  beginBreak,
  breakMinutesAfter,
  endSession,
  focusMs,
  isFocusing,
  nextWakeAt,
  setPresence,
  startSession,
  type Session,
} from '../src/core/session';

const MIN = 60_000;
const T0 = Date.parse('2026-12-12T09:00:00Z');
const manual = { autoStartNextBlock: false };
const auto = { autoStartNextBlock: true };

const start = (minutes: 25 | 50 | null = 25, extra = {}) =>
  startSession('s1', { nextStep: '  read chapter 6 ', minutes, ...extra }, T0);

describe('startSession', () => {
  it('needs a next step and trims it', () => {
    const s = start();
    expect(s).toMatchObject({ next_step: 'read chapter 6', phase: 'focus', strict: false, if_drift: null, topic: null });
    expect(() => startSession('x', { nextStep: '   ', minutes: 25 }, T0)).toThrow();
  });
});

describe('breakMinutesAfter', () => {
  it('is a fifth of the block, longer after every fourth', () => {
    expect(breakMinutesAfter(25, 1, 25 * MIN)).toBe(5);
    expect(breakMinutesAfter(50, 1, 50 * MIN)).toBe(10);
    expect(breakMinutesAfter(25, 4, 25 * MIN)).toBe(15);
    expect(breakMinutesAfter(50, 8, 50 * MIN)).toBe(20);
    expect(breakMinutesAfter(null, 1, 50 * MIN)).toBe(10);
    expect(breakMinutesAfter(null, 1, 120 * MIN)).toBe(15);
    expect(breakMinutesAfter(null, 1, 10 * MIN)).toBe(5);
  });
});

describe('advance', () => {
  it('prompts a wrap-up two minutes before the end, once', () => {
    const s = start();
    expect(advance(s, T0 + 22 * MIN, manual).events).toEqual([]);
    const r = advance(s, T0 + 23 * MIN, manual);
    expect(r.events).toEqual([{ type: 'wrapup' }]);
    expect(advance(r.session, T0 + 23.5 * MIN, manual).events).toEqual([]);
  });

  it('ends the block into a break, then waits for a tap', () => {
    let { session, events } = advance(start(), T0 + 25 * MIN, manual);
    expect(events).toEqual([{ type: 'block_end', minutes: 5 }]);
    expect(session).toMatchObject({ phase: 'break', break_minutes: 5, blocks_done: 1 });
    ({ session, events } = advance(session, T0 + 30 * MIN, manual));
    expect(events).toEqual([{ type: 'break_end', started: false }]);
    expect(session.phase).toBe('ready');
    expect(isFocusing(session)).toBe(false);
    session = beginBlock(session, T0 + 33 * MIN);
    expect(session).toMatchObject({ phase: 'focus', breaks_taken: 1, wrapup_shown: false });
  });

  it('catches up after the worker slept through several transitions', () => {
    const { session, events } = advance(start(25), T0 + 61 * MIN, auto);
    // 25 focus + 5 break + 25 focus + 5 break = 60, then the third block starts.
    expect(events.filter((e) => e.type === 'block_end')).toHaveLength(2);
    expect(events.filter((e) => e.type === 'break_end')).toHaveLength(2);
    expect(session).toMatchObject({ phase: 'focus', blocks_done: 2, phase_started_at_ms: T0 + 60 * MIN });
  });

  it('suggests a break once in open sessions at 50 minutes', () => {
    const s = start(null);
    expect(advance(s, T0 + 49 * MIN, manual).events).toEqual([]);
    const r = advance(s, T0 + 50 * MIN, manual);
    expect(r.events).toEqual([{ type: 'suggest_break', minutes: 10 }]);
    expect(r.session.phase).toBe('focus');
    expect(advance(r.session, T0 + 55 * MIN, manual).events).toEqual([]);
  });

  it('prompts a stand-up after 90 minutes without a real rest', () => {
    let s = start(null);
    s = advance(s, T0 + 50 * MIN, manual).session;
    const r = advance(s, T0 + 90 * MIN, manual);
    expect(r.events).toEqual([{ type: 'standup' }]);
  });

  it('a long break resets the stand-up clock; a short one does not', () => {
    let s = start(null);
    s = beginBreak(s, T0 + 60 * MIN, 2);
    s = beginBlock(s, T0 + 62 * MIN);
    expect(advance(s, T0 + 90 * MIN, manual).events).toContainEqual({ type: 'standup' });

    let t = start(null);
    t = beginBreak(t, T0 + 60 * MIN, 10);
    t = beginBlock(t, T0 + 70 * MIN);
    expect(advance(t, T0 + 100 * MIN, manual).events).not.toContainEqual({ type: 'standup' });
  });

  it('does nothing for an ended session', () => {
    const s = endSession(start(), 'done', T0 + MIN);
    expect(advance(s, T0 + 99 * MIN, auto)).toEqual({ session: s, events: [] });
    expect(nextWakeAt(s)).toBeNull();
  });
});

describe('nextWakeAt', () => {
  it('is the earliest pending moment', () => {
    const s = start(25);
    expect(nextWakeAt(s)).toBe(T0 + 23 * MIN);
    expect(nextWakeAt({ ...s, wrapup_shown: true })).toBe(T0 + 25 * MIN);
    expect(nextWakeAt(start(null))).toBe(T0 + 50 * MIN);
    expect(nextWakeAt(beginBreak(s, T0 + 10 * MIN, 5))).toBe(T0 + 15 * MIN);
    const ready: Session = { ...beginBreak(s, T0, 5), phase: 'ready' };
    expect(nextWakeAt(ready)).toBeNull();
  });

  it('agrees with advance: nothing new before it, something at it', () => {
    let s = start(50);
    for (let i = 0; i < 6; i++) {
      const wake = nextWakeAt(s);
      if (wake === null) break;
      expect(advance(s, wake - 1, manual).events).toEqual([]);
      const r = advance(s, wake, manual);
      expect(r.events.length).toBeGreaterThan(0);
      s = r.session.phase === 'ready' ? beginBlock(r.session, wake) : r.session;
    }
  });
});

describe('presence', () => {
  it('splits focus time into browser, outside and away', () => {
    let s = start(50);
    s = setPresence(s, 'outside', T0 + 10 * MIN);
    s = setPresence(s, 'away', T0 + 15 * MIN);
    s = setPresence(s, 'browser', T0 + 18 * MIN);
    s = endSession(s, 'done', T0 + 20 * MIN);
    expect(s).toMatchObject({ browser_ms: 12 * MIN, outside_ms: 5 * MIN, away_ms: 3 * MIN });
    expect(focusMs(s, T0 + 99 * MIN, true)).toBe(17 * MIN);
    expect(focusMs(s, T0 + 99 * MIN, false)).toBe(12 * MIN);
  });

  it('does not count breaks', () => {
    let s = start(25);
    s = beginBreak(s, T0 + 25 * MIN);
    s = setPresence(s, 'outside', T0 + 27 * MIN);
    s = beginBlock(s, T0 + 30 * MIN);
    expect(focusMs(s, T0 + 31 * MIN, true)).toBe(26 * MIN);
  });

  it('a long away stretch counts as rest', () => {
    let s = start(null);
    s = setPresence(s, 'away', T0 + 40 * MIN);
    s = setPresence(s, 'browser', T0 + 46 * MIN);
    expect(s.rested_at_ms).toBe(T0 + 46 * MIN);
  });
});
