// The one IndexedDB database. Each version's upgrade runs in order, so a user on
// any older build migrates step by step. Everything stays on this device.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Session } from '../core/session';
import type { VisitRecord } from './visits';

export interface Schema extends DBSchema {
  visits: { key: number; value: VisitRecord; indexes: { by_start: number } };
  /** Finished sessions (the active one lives in storage.local). */
  sessions: { key: string; value: Session; indexes: { by_start: number } };
}

export const DB_NAME = 'adaptifocus';
export const DB_VERSION = 2;

export type Db = IDBPDatabase<Schema>;

export function openDb(name = DB_NAME): Promise<Db> {
  return openDB<Schema>(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const visits = db.createObjectStore('visits', { keyPath: 'id', autoIncrement: true });
        visits.createIndex('by_start', 'started_at_ms');
      }
      if (oldVersion < 2) {
        const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
        sessions.createIndex('by_start', 'started_at_ms');
      }
    },
  });
}

/** Everything in the database, for export. */
export async function exportDb(name?: string): Promise<{ visits: unknown[]; sessions: unknown[] }> {
  const db = await openDb(name);
  return { visits: await db.getAll('visits'), sessions: await db.getAll('sessions') };
}

/** Empties every store (the database itself stays, so open connections keep working). */
export async function clearDb(name?: string): Promise<void> {
  const db = await openDb(name);
  const tx = db.transaction(['visits', 'sessions'], 'readwrite');
  await Promise.all([tx.objectStore('visits').clear(), tx.objectStore('sessions').clear(), tx.done]);
}
