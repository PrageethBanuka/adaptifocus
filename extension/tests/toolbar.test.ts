import { describe, expect, it } from 'vitest';
import { beginBreak, setPresence, startSession } from '../src/core/session';
import { clockFor, formatDuration, formatTimer, ringFor } from '../src/core/toolbar';

const MIN = 60_000;
const T0 = Date.parse('2026-12-12T09:00:00Z');
const timed = startSession('s', { nextStep: 'x', minutes: 25 }, T0);
const open = startSession('o', { nextStep: 'x', minutes: null }, T0);

describe('clockFor', () => {
  it('counts down timed blocks and breaks, up in open blocks', () => {
    expect(clockFor(null, T0).phase).toBe('idle');
    expect(clockFor(timed, T0 + 6 * MIN + 18_000)).toMatchObject({ phase: 'focus', remainingMs: 18 * MIN + 42_000, block: 1 });
    expect(clockFor(open, T0 + 7 * MIN)).toMatchObject({ phase: 'focus', remainingMs: null, elapsedMs: 7 * MIN, endsAt: null });
    expect(clockFor(beginBreak(timed, T0 + 25 * MIN), T0 + 26 * MIN)).toMatchObject({ phase: 'break', remainingMs: 4 * MIN, block: 1 });
    expect(clockFor(timed, T0 + 99 * MIN).remainingMs).toBe(0);
  });
});

describe('format', () => {
  it('formats timers and durations', () => {
    expect(formatTimer(18 * MIN + 42_000)).toBe('18:42');
    expect(formatTimer(59_999)).toBe('0:59');
    expect(formatTimer(65 * MIN + 9_000)).toBe('1:05:09');
    expect(formatTimer(-5)).toBe('0:00');
    expect(formatDuration(72 * MIN)).toBe('1 h 12 m');
    expect(formatDuration(35 * MIN + 59_000)).toBe('35 m');
  });
});

describe('ringFor', () => {
  it('fills with the block, ember on breaks, dashed with another app in front', () => {
    expect(ringFor(null, T0)).toMatchObject({ kind: 'idle' });
    expect(ringFor(timed, T0 + 5 * MIN)).toEqual({ kind: 'ring', progress: 0.2, tone: 'sea', dashed: false });
    expect(ringFor(open, T0 + 25 * MIN).progress).toBe(0.5);
    expect(ringFor(open, T0 + 80 * MIN).progress).toBe(1);
    expect(ringFor(beginBreak(timed, T0, 5), T0 + MIN)).toMatchObject({ tone: 'ember', progress: 0.2 });
    expect(ringFor(setPresence(timed, 'outside', T0 + MIN), T0 + 2 * MIN).dashed).toBe(true);
    expect(ringFor({ ...timed, phase: 'ready' }, T0)).toMatchObject({ tone: 'ember', progress: 1 });
  });
});
