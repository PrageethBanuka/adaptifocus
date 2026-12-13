import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { bestWindow, currentLabel, dailyFocus, focusShare, studyByHour, summarizeWeek } from '../src/core/aggregate';
import { coordinate } from '../src/core/coordinator';
import { applyRule, matchRule, titleKey, type Rule } from '../src/core/rules';
import { beginBreak, beginBlock, endSession, startSession } from '../src/core/session';
import background from '../src/entrypoints/background';
import type { Response } from '../src/messages';
import { addRule, getRules } from '../src/storage/rules';
import { stubMissingApis } from './helpers/browser';

const rule = (over: Partial<Rule>): Rule => ({
  id: Math.random().toString(36),
  domain: 'youtube.com',
  title_key: null,
  label: 'study',
  created_at_ms: 1,
  ...over,
});

describe('matchRule', () => {
  it('prefers page rules, then the most specific domain, then the newest', () => {
    const site = rule({ label: 'distraction' });
    const page = rule({ title_key: 'linear algebra lecture 3', label: 'study' });
    expect(matchRule([site, page], 'youtube.com', 'Linear Algebra lecture 3 - YouTube')).toBe(page);
    expect(matchRule([site, page], 'youtube.com', 'Linear Algebra lecture 3 part 2 - YouTube')).toBe(site);
    expect(matchRule([site, page], 'youtube.com', 'Funny cats - YouTube')).toBe(site);
    expect(matchRule([site], 'm.youtube.com', 'x')).toBe(site);
    expect(matchRule([site], 'notyoutube.com', 'x')).toBeNull();
    const sub = rule({ domain: 'docs.google.com', label: 'study' });
    const parent = rule({ domain: 'google.com', label: 'neutral' });
    expect(matchRule([parent, sub], 'docs.google.com', 'x')).toBe(sub);
    const newer = rule({ label: 'neutral', created_at_ms: 5 });
    expect(matchRule([site, newer], 'youtube.com', 'x')).toBe(newer);
    expect(matchRule([site], null, 'x')).toBeNull();
  });

  it('titleKey drops the site suffix', () => {
    expect(titleKey('funny cat - YouTube')).toBe('funny cat');
    expect(titleKey('Inbox (3) | Gmail')).toBe('inbox (3)');
    expect(titleKey('Plain title')).toBe('plain title');
  });

  it('applyRule overrides the label and decides again', () => {
    const input = { current_url: 'https://www.youtube.com/watch?v=1', current_title: 'funny cat - YouTube', current_domain: 'youtube.com', time_on_current_seconds: 600, session_active: true };
    const base = coordinate(input);
    expect(base.context.classification).toBe('distraction');
    const ruled = applyRule(base, rule({ label: 'study' }), { time_on_current_seconds: 600, current_domain: 'youtube.com', session_active: true });
    expect(ruled.context).toMatchObject({ classification: 'study', confidence: 1, reasons: ['You labelled this site'] });
    expect(ruled.decision.level).toBe('none');
  });
});

describe('aggregate', () => {
  const MIN = 60_000;
  const MON = Date.parse('2026-12-07T00:00:00Z');
  const starts = Array.from({ length: 7 }, (_, i) => MON + i * 24 * 60 * MIN);
  const end = MON + 7 * 24 * 60 * MIN;
  const session = (startMs: number, minutes: number, outcome: 'done' | 'partly' | 'not_today' | null) => {
    let s = startSession(String(startMs), { nextStep: 'x', minutes: 25 }, startMs);
    s = beginBreak(s, startMs + minutes * MIN, 5);
    s = beginBlock(s, startMs + (minutes + 5) * MIN);
    return endSession(s, outcome, startMs + (minutes + 5) * MIN);
  };

  it('sums focus per day and summarises the week', () => {
    const sessions = [
      session(MON + 9 * 60 * MIN, 25, 'done'),
      session(MON + 24 * 60 * MIN + 10 * 60 * MIN, 50, 'partly'),
      session(MON + 24 * 60 * MIN + 14 * 60 * MIN, 25, 'not_today'),
      session(MON - MIN, 25, 'done'), // before the week
    ];
    const days = dailyFocus(sessions, starts, end);
    expect(days.map((d) => d.browser_ms / MIN)).toEqual([25, 75, 0, 0, 0, 0, 0]);
    const week = summarizeWeek(sessions.slice(0, 3), days, true);
    expect(week).toMatchObject({ sessions: 3, focus_days: 2, longest_day: 1, done: 1, partly: 1, not_today: 1, breaks: 3, focus_ms: 100 * MIN });
  });

  const visit = (hour: number, seconds: number, label: 'study' | 'distraction', session_id: string | null = 's', title = 'x') => ({
    domain: 'youtube.com',
    title,
    timestamp: `2026-12-08T${String(hour).padStart(2, '0')}:10:00+05:30`,
    started_at_ms: 0,
    duration_seconds: seconds,
    classification: label,
    session_id,
  });

  it('finds the best hours and the focus share, honouring corrections', () => {
    const visits = [visit(9, 600, 'study'), visit(10, 900, 'study'), visit(15, 300, 'study'), visit(10, 300, 'distraction'), visit(11, 999, 'study', null)];
    const hours = studyByHour(visits, []);
    expect(hours[9]).toBe(600);
    expect(hours[11]).toBe(0);
    expect(bestWindow(hours)).toBe(9);
    expect(bestWindow(Array(24).fill(0))).toBeNull();
    expect(focusShare(visits, [])).toBeCloseTo(1800 / 2100);
    const fix = rule({ title_key: 'cats explained', label: 'study' });
    const cats = visit(10, 300, 'distraction', 's', 'Cats explained - YouTube');
    expect(currentLabel(cats, [fix])).toEqual({ label: 'study', byRule: true });
    expect(focusShare([cats], [])).toBe(0);
    expect(focusShare([cats], [fix])).toBe(1);
  });
});

describe('the current page in the popup', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    globalThis.indexedDB = new IDBFactory();
    stubMissingApis();
    vi.useRealTimers();
    background.main();
  });

  /** The fake reports the previously focused window as "last focused": focus two, use the first. */
  async function focusedWindow(): Promise<number> {
    const first = await fakeBrowser.windows.create({ focused: true });
    await fakeBrowser.windows.create({ focused: true });
    return first!.id!;
  }

  const page = async () => {
    const r = (await fakeBrowser.runtime.sendMessage({ type: 'page.current' })) as Response;
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.state.page;
  };

  it('labels the active tab and follows a correction', async () => {
    const windowId = await focusedWindow();
    const tab = await fakeBrowser.tabs.create({ windowId, url: 'https://www.youtube.com/results?search_query=funny+cat', active: true });
    await fakeBrowser.tabs.update(tab.id!, { title: 'funny cat - YouTube' } as never);
    expect(await page()).toMatchObject({ domain: 'youtube.com', classification: 'distraction', title_key: 'funny cat', tier: 'regex' });

    await addRule(rule({ title_key: 'funny cat', label: 'study' }));
    expect(await getRules()).toHaveLength(1);
    expect(await page()).toMatchObject({ classification: 'study', tier: 'rule' });
  });

  it('is null for pages that are not on the web', async () => {
    await fakeBrowser.tabs.create({ windowId: await focusedWindow(), url: 'chrome://settings/', active: true });
    expect(await page()).toBeNull();
  });
});
