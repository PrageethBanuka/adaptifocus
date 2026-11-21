import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openVisitStore, type VisitRecord } from '../src/storage/visits';

function visit(startedAtMs: number, domain = 'github.com'): VisitRecord {
  return {
    url: `https://${domain}/`,
    domain,
    title: 'Home',
    timestamp: new Date(startedAtMs).toISOString(),
    started_at_ms: startedAtMs,
    duration_seconds: 60,
    classification: 'study',
    confidence: 0.9,
    tier: 'regex',
    priors_version: '1.0.0',
    shadow_decision: { should_intervene: false, level: 'none', message: '', urgency: 0, cooldown_seconds: 30 },
  };
}

const T0 = Date.parse('2026-11-21T10:00:00Z');

describe('VisitStore', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('puts visits and assigns increasing ids', async () => {
    const store = await openVisitStore();
    const a = await store.put(visit(T0));
    const b = await store.put(visit(T0 + 1000));
    expect(b).toBeGreaterThan(a);
    expect(await store.recent(10)).toEqual([
      { ...visit(T0), id: a },
      { ...visit(T0 + 1000), id: b },
    ]);
  });

  it('recent(n) returns the n latest by start time, oldest first', async () => {
    const store = await openVisitStore();
    // Written out of order: a visit's record is written when it closes.
    for (const offset of [3, 1, 4, 2, 0]) await store.put(visit(T0 + offset * 60_000, `d${offset}.com`));
    const recent = await store.recent(3);
    expect(recent.map((v) => v.domain)).toEqual(['d2.com', 'd3.com', 'd4.com']);
    expect(await store.recent(0)).toEqual([]);
  });

  it('since(iso) is inclusive and respects offsets', async () => {
    const store = await openVisitStore();
    for (const minutes of [0, 30, 60, 90]) await store.put(visit(T0 + minutes * 60_000, `m${minutes}.com`));
    // 16:00 at +05:30 is 10:30Z.
    const since = await store.since('2026-11-21T16:00:00+05:30');
    expect(since.map((v) => v.domain)).toEqual(['m30.com', 'm60.com', 'm90.com']);
    await expect(store.since('nope')).rejects.toThrow(RangeError);
  });
});
