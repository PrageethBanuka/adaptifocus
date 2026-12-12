import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from '../src/entrypoints/background';
import type { Response } from '../src/messages';
import { openDb } from '../src/storage/db';
import { getActiveSession, getNextStart, getParked, openSessionStore } from '../src/storage/sessions';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '../src/storage/settings';
import { openVisitStore } from '../src/storage/visits';
import { stubMissingApis, type Stubs } from './helpers/browser';

const MIN = 60_000;
const T0 = Date.parse('2026-12-12T09:00:00Z');
let stubs: Stubs;

const send = async (message: unknown) => (await fakeBrowser.runtime.sendMessage(message)) as Response;
const startRequest = (minutes: 25 | 50 | null = 25) => ({ type: 'session.start', input: { nextStep: 'read chapter 6', minutes } });
const notificationIds = () =>
  vi.mocked(fakeBrowser.notifications.create).mock.calls.map((c) => c[0] as unknown as string);

/** Waits for queued background work: requests run in the same queue as events. */
const settle = () => send({ type: 'state' });

async function alarm(name: string, at: number) {
  vi.setSystemTime(at);
  await fakeBrowser.alarms.onAlarm.trigger({ name, scheduledTime: at, persistAcrossSessions: false });
  await settle();
}

describe('sessions in the background', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    globalThis.indexedDB = new IDBFactory();
    stubs = stubMissingApis();
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    background.main();
  });

  afterEach(() => vi.useRealTimers());

  it('starts a session from a page request and schedules the next wake-up', async () => {
    const response = await send(startRequest(50));
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    expect(response.state.session).toMatchObject({ next_step: 'read chapter 6', minutes: 50, phase: 'focus' });
    expect((await getSettings()).defaultMinutes).toBe(50);
    expect((await fakeBrowser.alarms.get('session-due'))?.scheduledTime).toBe(T0 + 48 * MIN);
    expect(await fakeBrowser.alarms.get('session-minute')).toBeDefined();
    expect(await fakeBrowser.action.getBadgeText({})).toBe('50m');
  });

  it('refuses a second session and invalid requests', async () => {
    await send(startRequest());
    expect(await send(startRequest())).toEqual({ ok: false, error: 'A session is already running' });
    // Invalid requests get no reply (the page's send() then throws "No response").
    expect(await send({ type: 'session.start', input: { nextStep: '', minutes: 25 } })).toBeUndefined();
  });

  it('ends a block into a break on the alarm, then starts the next from the notification button', async () => {
    await send(startRequest(25));
    await alarm('session-due', T0 + 25 * MIN);
    await settle();
    expect((await getActiveSession())?.phase).toBe('break');
    expect(notificationIds()).toContain('adaptifocus:break');
    expect(await fakeBrowser.action.getBadgeText({})).toBe('5m');

    await alarm('session-due', T0 + 30 * MIN);
    await settle();
    expect((await getActiveSession())?.phase).toBe('ready');

    vi.setSystemTime(T0 + 32 * MIN);
    await fakeBrowser.notifications.onButtonClicked.trigger('adaptifocus:break', 0);
    await settle();
    expect((await getActiveSession())?.phase).toBe('focus');
    expect((await getActiveSession())?.breaks_taken).toBe(1);
  });

  it('ends with an outcome, files the session and keeps the next-start note', async () => {
    await send(startRequest());
    vi.setSystemTime(T0 + 20 * MIN);
    const response = await send({ type: 'session.end', outcome: 'partly', nextStart: 'proof of lemma 2' });
    expect(response.ok && response.state.session).toBeNull();
    expect(await getNextStart()).toBe('proof of lemma 2');
    const [filed] = await (await openSessionStore()).since(0);
    expect(filed).toMatchObject({ outcome: 'partly', ended_at_ms: T0 + 20 * MIN, browser_ms: 20 * MIN });
    expect(await fakeBrowser.alarms.getAll()).toEqual([]);
    expect(await fakeBrowser.action.getBadgeText({})).toBe('');
  });

  it('treats a long gap between ticks as time away, and abandons after three hours', async () => {
    await send(startRequest(null));
    for (let m = 1; m <= 10; m++) await alarm('session-minute', T0 + m * MIN);
    await alarm('session-minute', T0 + 40 * MIN); // the computer slept for 30 minutes
    expect(await getActiveSession()).toMatchObject({ away_ms: 30 * MIN, browser_ms: 10 * MIN });
    expect((await getActiveSession())?.presence).not.toBe('away');

    await alarm('session-minute', T0 + 5 * 60 * MIN);
    expect(await getActiveSession()).toBeNull();
    const [filed] = await (await openSessionStore()).since(0);
    expect(filed).toMatchObject({ outcome: null, ended_at_ms: T0 + 40 * MIN });
  });

  it('backdates idle time and counts another app in front as outside', async () => {
    await send(startRequest(50));
    vi.setSystemTime(T0 + 10 * MIN);
    await fakeBrowser.windows.onFocusChanged.trigger(fakeBrowser.windows.WINDOW_ID_NONE);
    vi.setSystemTime(T0 + 20 * MIN);
    stubs.idleState = 'idle';
    await stubs.idleChanged.trigger('idle');
    await settle();
    const s = await getActiveSession();
    expect(s?.presence).toBe('away');
    // Away from 15 min (reported at 20, backdated by 5).
    expect(s).toMatchObject({ browser_ms: 10 * MIN, outside_ms: 5 * MIN, presence_since_ms: T0 + 15 * MIN });
  });

  it('parks thoughts and removes them', async () => {
    await send(startRequest());
    await send({ type: 'park', text: '  email the TA ' });
    const [thought] = await getParked();
    expect(thought).toMatchObject({ text: 'email the TA', session_id: (await getActiveSession())?.id });
    const response = await send({ type: 'unpark', id: thought!.id });
    expect(response.ok && response.state.parked).toEqual([]);
  });

  it("reports today's focus time across finished and running sessions", async () => {
    await send(startRequest());
    vi.setSystemTime(T0 + 20 * MIN);
    await send({ type: 'session.end', outcome: 'done', nextStart: null });
    await send(startRequest());
    vi.setSystemTime(T0 + 30 * MIN);
    const response = await send({ type: 'state' });
    expect(response.ok && response.state.todayFocusMs).toBe(30 * MIN);
  });

  it('tags visits with the running session', async () => {
    await send(startRequest());
    await fakeBrowser.tabs.create({ url: 'https://ocw.mit.edu/linear-algebra', active: true });
    vi.setSystemTime(T0 + MIN);
    await fakeBrowser.tabs.create({ url: 'https://github.com/', active: true });
    const store = await openVisitStore();
    await settle();
    expect(await store.recent(5)).toHaveLength(1);
    expect((await store.recent(1))[0]?.session_id).toBe((await getActiveSession())?.id);
  });

  it('opens onboarding on install', async () => {
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' } as never);
    await vi.waitFor(async () =>
      expect((await fakeBrowser.tabs.query({})).map((t) => t.url)).toContain(
        'chrome-extension://test-extension-id/onboarding.html',
      ),
    );
  });

  describe('address bar', () => {
    it('starts with a length, then parks while running', async () => {
      await stubs.omniboxEntered.trigger('50 write the intro');
      await settle();
    expect((await getActiveSession())?.minutes).toBe(50);
      expect(notificationIds()).toContain('adaptifocus:started');

      await stubs.omniboxEntered.trigger('book flights');
      await settle();
    expect((await getParked()).map((t) => t.text)).toEqual(['book flights']);
      expect((await getActiveSession())?.next_step).toBe('write the intro');
    });

    it('suggests lengths while typing', async () => {
      await updateSettings({ defaultMinutes: 25 });
      const suggest = vi.fn();
      await stubs.omniboxChanged.trigger('read ch 6', suggest);
      await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
      expect(stubs.defaultSuggestion?.description).toBe('Start 25 min: <match>read ch 6</match>');
      expect(suggest.mock.calls[0]?.[0]).toHaveLength(3);
    });
  });
});

describe('settings', () => {
  beforeEach(() => fakeBrowser.reset());

  it('falls back to defaults for missing or invalid values', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    await fakeBrowser.storage.local.set({ settings: { defaultMinutes: 40, bedtime: '25:00', fadePages: false, extra: 1 } });
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, fadePages: false });
  });

  it('defaults keep nudges inside sessions and strict mode off', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      onboarded: false,
      nudgeOutsideSessions: false,
      strongestStep: 'pause_card',
      outsideCountsAsFocus: true,
      titleRetentionDays: 30,
    });
  });
});

describe('database migration', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('keeps v1 visits and adds the sessions store', async () => {
    const v1 = await openDB('adaptifocus', 1, {
      upgrade(db) {
        db.createObjectStore('visits', { keyPath: 'id', autoIncrement: true }).createIndex('by_start', 'started_at_ms');
      },
    });
    await v1.put('visits', { url: 'https://a.com/', started_at_ms: 1 });
    v1.close();

    const db = await openDb();
    expect([...db.objectStoreNames].sort()).toEqual(['sessions', 'visits']);
    expect(await db.count('visits')).toBe(1);
  });
});
