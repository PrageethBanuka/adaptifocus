// Visit log in IndexedDB. Everything stays on this device.
import type { Classification, InterventionProposal } from '../core/contracts';
import { openDb } from './db';

export interface VisitRecord {
  id?: number;
  url: string;
  domain: string | null;
  title: string;
  /** Visit start, local time with offset (e.g. 2026-11-21T14:05:00+05:30); its hour is the local hour. */
  timestamp: string;
  /** Visit start as epoch ms, for ordering and range queries. */
  started_at_ms: number;
  duration_seconds: number;
  classification: Classification;
  confidence: number;
  tier: string;
  priors_version: string;
  /** What v2 would have done. Shadow mode: stored, never shown. */
  shadow_decision: InterventionProposal;
  /** The session running when the visit started (absent in records from before sessions). */
  session_id?: string | null;
  /** The user's rule that decided the label, if any. */
  rule_id?: string | null;
}

export type StoredVisit = VisitRecord & { id: number };

export interface VisitStore {
  put(visit: VisitRecord): Promise<number>;
  /** The `n` most recent visits, oldest first. */
  recent(n: number): Promise<StoredVisit[]>;
  /** Visits that started at or after `iso`, oldest first. */
  since(iso: string): Promise<StoredVisit[]>;
}

export async function openVisitStore(name?: string): Promise<VisitStore> {
  const db = await openDb(name);

  return {
    put: (visit) => db.put('visits', visit),

    async recent(n) {
      const visits: StoredVisit[] = [];
      let cursor = await db.transaction('visits').store.index('by_start').openCursor(null, 'prev');
      while (cursor && visits.length < n) {
        visits.push(cursor.value as StoredVisit);
        cursor = await cursor.continue();
      }
      return visits.reverse();
    },

    async since(iso) {
      const from = Date.parse(iso);
      if (Number.isNaN(from)) throw new RangeError(`Invalid ISO timestamp: ${iso}`);
      return (await db.getAllFromIndex('visits', 'by_start', IDBKeyRange.lowerBound(from))) as StoredVisit[];
    },
  };
}
