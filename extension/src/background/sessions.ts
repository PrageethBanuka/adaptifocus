// Runs sessions in the background: applies requests from pages and the address
// bar, wakes on alarms, keeps the badge current and shows break prompts as
// system notifications (visible even when another app is in front).
import { browser } from 'wxt/browser';
import { notificationCopy } from '../copy';
import {
  advance,
  beginBlock,
  beginBreak,
  endSession,
  focusMs,
  nextWakeAt,
  setPresence,
  startSession,
  type Presence,
  type Session,
  type SessionEvent,
  type StartInput,
} from '../core/session';
import { badgeFor, ringFor } from '../core/toolbar';
import { setToolbarIcon } from './icon';
import { currentPage } from './page';
import type { Request, State } from '../messages';
import {
  getActiveSession,
  getNextStart,
  getParked,
  openSessionStore,
  park,
  setActiveSession,
  setNextStart,
  unpark,
} from '../storage/sessions';
import { getSettings, updateSettings } from '../storage/settings';

export const ALARM_DUE = 'session-due';
export const ALARM_MINUTE = 'session-minute';
const HEARTBEAT = 'heartbeat';
/** A gap longer than this between minute ticks means Chrome was closed or the computer slept. */
const GAP_MS = 3 * 60_000;
/** A session left this long without Chrome running ends on its own, without an outcome. */
const ABANDON_MS = 3 * 60 * 60_000;
/** Idle threshold. Time is backdated to when input stopped. */
export const IDLE_SECONDS = 5 * 60;

const COLORS = { sea: '#1d8478', ember: '#b5603b' } as const;
const NOTIFY_PREFIX = 'adaptifocus:';

const uuid = () => crypto.randomUUID();

/** Focus time today (local day): finished sessions plus the running one. */
async function todayFocusMs(session: Session | null, outsideCounts: boolean, now: number): Promise<number> {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const finished = await (await openSessionStore()).since(midnight);
  const live = session ? focusMs(session, now, outsideCounts) : 0;
  return finished.reduce((sum, s) => sum + focusMs(s, now, outsideCounts), live);
}

async function state(now = Date.now()): Promise<State> {
  const [session, settings, parked, nextStart] = await Promise.all([
    getActiveSession(),
    getSettings(),
    getParked(),
    getNextStart(),
  ]);
  const today = await todayFocusMs(session, settings.outsideCountsAsFocus, now);
  return { session, settings, parked, nextStart, now, todayFocusMs: today };
}

async function notify(kind: string, content: { title: string; message: string; button?: string }): Promise<void> {
  await browser.notifications.create(NOTIFY_PREFIX + kind, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: content.title,
    message: content.message,
    buttons: content.button ? [{ title: content.button }] : undefined,
    silent: true,
  });
}

async function announce(session: Session, event: SessionEvent): Promise<void> {
  const copy = notificationCopy;
  switch (event.type) {
    case 'wrapup':
      return notify('wrapup', copy.wrapup(session.next_step));
    case 'block_end':
      return notify('break', copy.blockEnd(event.minutes));
    case 'break_end':
      return event.started
        ? notify('break', copy.nextBlockStarted(session.next_step))
        : notify('break', copy.breakOver(session.next_step));
    case 'suggest_break':
      return notify('suggest', copy.suggestBreak(event.minutes));
    case 'standup':
      return notify('standup', copy.standup());
  }
}

async function render(session: Session | null, now: number): Promise<void> {
  const badge = badgeFor(session, now);
  await browser.action.setBadgeText({ text: badge.text });
  await browser.action.setBadgeBackgroundColor({ color: COLORS[badge.tone] });
  await setToolbarIcon(ringFor(session, now));
}

/** Save the session, keep alarms and badge in step with it. */
async function commit(session: Session | null, now: number): Promise<void> {
  await setActiveSession(session);
  await browser.alarms.clear(ALARM_DUE);
  const wake = session ? nextWakeAt(session) : null;
  if (wake !== null) await browser.alarms.create(ALARM_DUE, { when: Math.max(wake, now + 1000) });
  if (session) {
    if (!(await browser.alarms.get(ALARM_MINUTE))) await browser.alarms.create(ALARM_MINUTE, { periodInMinutes: 1 });
    await browser.storage.local.set({ [HEARTBEAT]: now });
  } else {
    await browser.alarms.clear(ALARM_MINUTE);
  }
  await render(session, now);
}

async function finish(session: Session, outcome: Session['outcome'], endedAt: number): Promise<void> {
  const ended = endSession(session, outcome, endedAt);
  await (await openSessionStore()).put(ended);
  await commit(null, endedAt);
}

export async function start(input: StartInput, now = Date.now()): Promise<Session> {
  if (await getActiveSession()) throw new Error('A session is already running');
  const session = startSession(uuid(), input, now);
  await updateSettings({ defaultMinutes: session.minutes });
  await setNextStart(null);
  await commit(session, now);
  return session;
}

export async function parkThought(text: string, now = Date.now()): Promise<void> {
  const session = await getActiveSession();
  await park({ id: uuid(), text: text.trim().slice(0, 140), created_at_ms: now, session_id: session?.id ?? null });
}

/** Alarm, startup or wake: catch up on everything due, treating long gaps as time away. */
export async function tick(now = Date.now()): Promise<void> {
  let session = await getActiveSession();
  if (!session) return render(null, now);

  const last = (await browser.storage.local.get(HEARTBEAT))[HEARTBEAT];
  const heartbeat = typeof last === 'number' ? last : now;
  const gap = now - heartbeat > GAP_MS;
  if (now - heartbeat > ABANDON_MS) return finish(session, null, heartbeat);
  if (gap) session = setPresence(session, 'away', Math.max(heartbeat, session.presence_since_ms));

  const settings = await getSettings();
  const result = advance(session, now, { autoStartNextBlock: settings.autoStartNextBlock });
  session = gap ? setPresence(result.session, await presenceNow(), now) : result.session;
  await commit(session, now);
  for (const event of result.events) await announce(session, event);
}

/** Where attention is now: idle or locked → away; a Chrome window in front → browser; else outside. */
export async function presenceNow(): Promise<Presence> {
  const idle = await browser.idle.queryState(IDLE_SECONDS);
  if (idle === 'locked') return 'away';
  if (idle === 'idle' && (await browser.tabs.query({ audible: true })).length === 0) return 'away';
  const window = await browser.windows.getLastFocused().catch(() => null);
  return window?.focused ? 'browser' : 'outside';
}

/** Window focus or idle state changed. `since` backdates the change (idle starts before it is reported). */
export async function presenceChanged(presence: Presence, now = Date.now(), since = now): Promise<void> {
  const session = await getActiveSession();
  if (!session) return;
  const at = Math.min(now, Math.max(session.presence_since_ms, since));
  const next = setPresence(session, presence, at);
  await setActiveSession(next);
  if (next !== session) await render(next, now);
}

/** Handle a validated request from an extension page. */
export async function handle(request: Request, now = Date.now()): Promise<State> {
  switch (request.type) {
    case 'session.start':
      await start(request.input, now);
      break;
    case 'session.end': {
      const session = await getActiveSession();
      if (session) await finish(session, request.outcome, now);
      await setNextStart(request.nextStart ?? null);
      break;
    }
    case 'session.break': {
      const session = await getActiveSession();
      if (session) await commit(beginBreak(session, now), now);
      break;
    }
    case 'session.resume': {
      const session = await getActiveSession();
      if (session) await commit(beginBlock(session, now), now);
      break;
    }
    case 'park':
      await parkThought(request.text, now);
      break;
    case 'unpark':
      await unpark(request.id);
      break;
    case 'state':
      break;
    case 'page.current':
      return { ...(await state(now)), page: await currentPage(now) };
  }
  return state(now);
}

/** A button on one of our notifications was pressed. */
export async function notificationButton(id: string, now = Date.now()): Promise<void> {
  if (!id.startsWith(NOTIFY_PREFIX)) return;
  const kind = id.slice(NOTIFY_PREFIX.length);
  const session = await getActiveSession();
  if (!session) return;
  if (kind === 'break') await commit(beginBlock(session, now), now);
  if (kind === 'suggest') await commit(beginBreak(session, now), now);
  await browser.notifications.clear(id);
}

export const announceStarted = (session: Session) =>
  notify('started', notificationCopy.started(session.minutes, session.next_step));
export const announceParked = (text: string) => notify('parked', notificationCopy.parked(text));
