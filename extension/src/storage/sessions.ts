// Session storage. The running session, the parking lot and the "where should
// next-you start?" note live in storage.local (small, survives restarts);
// finished sessions go to IndexedDB for insights.
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { Session } from '../core/session';
import { openDb } from './db';

const ACTIVE = 'activeSession';
const PARKED = 'parked';
const NEXT_START = 'nextStart';
const MAX_PARKED = 50;

export async function getActiveSession(): Promise<Session | null> {
  const stored = (await browser.storage.local.get(ACTIVE))[ACTIVE];
  const parsed = Session.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

export async function setActiveSession(session: Session | null): Promise<void> {
  if (session) await browser.storage.local.set({ [ACTIVE]: session });
  else await browser.storage.local.remove(ACTIVE);
}

export const ParkedThought = z.object({
  id: z.string(),
  text: z.string(),
  created_at_ms: z.number(),
  session_id: z.string().nullable(),
});
export type ParkedThought = z.output<typeof ParkedThought>;

export async function getParked(): Promise<ParkedThought[]> {
  const parsed = z.array(ParkedThought).safeParse((await browser.storage.local.get(PARKED))[PARKED]);
  return parsed.success ? parsed.data : [];
}

/** Adds a thought to the parking lot (newest last, oldest dropped past 50). */
export async function park(thought: ParkedThought): Promise<ParkedThought[]> {
  const next = [...(await getParked()), thought].slice(-MAX_PARKED);
  await browser.storage.local.set({ [PARKED]: next });
  return next;
}

export async function unpark(id: string): Promise<ParkedThought[]> {
  const next = (await getParked()).filter((t) => t.id !== id);
  await browser.storage.local.set({ [PARKED]: next });
  return next;
}

export async function getNextStart(): Promise<string | null> {
  const note = (await browser.storage.local.get(NEXT_START))[NEXT_START];
  return typeof note === 'string' && note.trim() ? note : null;
}

export async function setNextStart(note: string | null): Promise<void> {
  const text = note?.trim().slice(0, 140);
  if (text) await browser.storage.local.set({ [NEXT_START]: text });
  else await browser.storage.local.remove(NEXT_START);
}

export interface SessionStore {
  put(session: Session): Promise<string>;
  /** Finished sessions that started at or after `ms`, oldest first. */
  since(ms: number): Promise<Session[]>;
}

export async function openSessionStore(name?: string): Promise<SessionStore> {
  const db = await openDb(name);
  return {
    put: (session) => db.put('sessions', session),
    since: (ms) => db.getAllFromIndex('sessions', 'by_start', IDBKeyRange.lowerBound(ms)),
  };
}
