import { describe, expect, it } from 'vitest';
import { badgeFor } from '../src/core/toolbar';
import { beginBreak, startSession } from '../src/core/session';
import { LONG_DAY_MS, nearBedtime, parseClock, suggestRestToday, suggestedMinutes } from '../src/core/wellbeing';

const at = (hhmm: string) => parseClock(hhmm);

describe('bedtime', () => {
  it('runs from an hour before bedtime to five hours after, across midnight', () => {
    expect(nearBedtime(at('21:59'), '23:00')).toBe(false);
    expect(nearBedtime(at('22:00'), '23:00')).toBe(true);
    expect(nearBedtime(at('01:30'), '23:00')).toBe(true);
    expect(nearBedtime(at('03:59'), '23:00')).toBe(true);
    expect(nearBedtime(at('04:00'), '23:00')).toBe(false);
    expect(nearBedtime(at('23:30'), '00:30')).toBe(true);
    expect(nearBedtime(at('12:00'), null)).toBe(false);
    expect(() => parseClock('24:00')).toThrow(RangeError);
  });

  it('pre-selects 25 minutes near bedtime', () => {
    expect(suggestedMinutes(50, at('22:30'), '23:00')).toBe(25);
    expect(suggestedMinutes(50, at('15:00'), '23:00')).toBe(50);
  });

  it('suggests rest once after four hours', () => {
    expect(suggestRestToday(LONG_DAY_MS, false, true)).toBe(true);
    expect(suggestRestToday(LONG_DAY_MS, true, true)).toBe(false);
    expect(suggestRestToday(LONG_DAY_MS, false, false)).toBe(false);
    expect(suggestRestToday(LONG_DAY_MS - 1, false, true)).toBe(false);
  });
});

describe('badgeFor', () => {
  const T0 = Date.parse('2026-12-12T09:00:00Z');
  const s = startSession('s', { nextStep: 'x', minutes: 25 }, T0);
  it('shows minutes left, elapsed for open sessions, and ember on breaks', () => {
    expect(badgeFor(null, T0)).toEqual({ text: '', tone: 'sea' });
    expect(badgeFor(s, T0 + 30_000)).toEqual({ text: '25m', tone: 'sea' });
    expect(badgeFor(s, T0 + 24.5 * 60_000)).toEqual({ text: '1m', tone: 'sea' });
    expect(badgeFor({ ...s, minutes: null }, T0 + 61 * 60_000)).toEqual({ text: '61m', tone: 'sea' });
    expect(badgeFor(beginBreak(s, T0, 5), T0 + 60_000)).toEqual({ text: '4m', tone: 'ember' });
    expect(badgeFor({ ...s, phase: 'ready' }, T0)).toEqual({ text: '•', tone: 'ember' });
  });
});
