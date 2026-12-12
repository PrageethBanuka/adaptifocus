import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from '../src/entrypoints/background';
import { PRIORS_VERSION } from '../src/core/priors';
import { hourFromIso } from '../src/core/py';
import { openVisitStore } from '../src/storage/visits';
import { localIsoTimestamp } from '../src/time';
import { stubMissingApis } from './helpers/browser';

const T0 = Date.parse('2026-11-21T09:00:00Z');

describe('background', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    globalThis.indexedDB = new IDBFactory();
    stubMissingApis();
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    background.main();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openVisit() {
    return (await fakeBrowser.storage.session.get('openVisit')).openVisit as { url: string; title: string } | undefined;
  }

  it('one tab switch stores one visit, classified in shadow mode', async () => {
    const youtube = await fakeBrowser.tabs.create({ url: 'https://www.youtube.com/watch?v=1', active: true });
    // The title arrives after the URL, as in Chrome.
    const title = 'Funny cat compilation';
    await fakeBrowser.tabs.onUpdated.trigger(youtube.id!, { title }, { ...youtube, active: true, title });
    await vi.waitFor(async () => expect((await openVisit())?.title).toBe('Funny cat compilation'));

    vi.setSystemTime(T0 + 90_000);
    await fakeBrowser.tabs.create({ url: 'https://github.com/wxt-dev/wxt', active: true });

    const store = await openVisitStore();
    await vi.waitFor(async () => expect(await store.recent(10)).toHaveLength(1));
    const [visit] = await store.recent(10);
    expect(visit).toMatchObject({
      url: 'https://www.youtube.com/watch?v=1',
      domain: 'youtube.com',
      title: 'Funny cat compilation',
      timestamp: localIsoTimestamp(T0),
      started_at_ms: T0,
      duration_seconds: 90,
      classification: 'distraction',
      tier: 'regex',
      priors_version: PRIORS_VERSION,
      // No history yet: default 0.5 domain risk → warn threshold 90 s.
      shadow_decision: { should_intervene: true, level: 'warn' },
    });
    expect(await openVisit()).toMatchObject({ url: 'https://github.com/wxt-dev/wxt' });
  });

  it('caps a visit at 30 minutes and closes it when the browser loses focus', async () => {
    await fakeBrowser.tabs.create({ url: 'https://github.com/', active: true });
    await vi.waitFor(async () => expect(await openVisit()).toBeDefined());

    vi.setSystemTime(T0 + 3 * 60 * 60_000);
    await fakeBrowser.windows.onFocusChanged.trigger(fakeBrowser.windows.WINDOW_ID_NONE);

    const store = await openVisitStore();
    await vi.waitFor(async () => expect(await store.recent(10)).toHaveLength(1));
    expect((await store.recent(1))[0]?.duration_seconds).toBe(30 * 60);
    expect(await openVisit()).toBeUndefined();
  });

  it('ignores pages that are not http(s)', async () => {
    await fakeBrowser.tabs.create({ url: 'chrome://newtab/', active: true });
    await vi.waitFor(async () => expect(await openVisit()).toBeUndefined());
  });
});

describe('localIsoTimestamp', () => {
  it('writes local time with an offset that the pattern agent reads as the local hour', () => {
    const ts = localIsoTimestamp(T0);
    expect(ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(hourFromIso(ts)).toBe(new Date(T0).getHours());
  });
});
