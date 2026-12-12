// Tracks the focused tab as a sequence of visits. When a visit closes it is
// classified with the ported agents in shadow mode (decision stored, nothing
// shown) and written to IndexedDB. Also runs sessions (see background/sessions.ts)
// and the address-bar start. No network calls.
import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { omnibox } from '../background/omnibox';
import * as sessions from '../background/sessions';
import { runCascade } from '../core/cascade';
import { coordinate } from '../core/coordinator';
import { PRIORS_VERSION } from '../core/priors';
import { extractDomain } from '../core/py';
import { isFocusing } from '../core/session';
import { Request, type Response } from '../messages';
import { getActiveSession } from '../storage/sessions';
import { getSettings } from '../storage/settings';
import { openVisitStore, type VisitStore } from '../storage/visits';
import { localIsoTimestamp } from '../time';

const OPEN_VISIT_KEY = 'openVisit';
const MAX_VISIT_SECONDS = 30 * 60;
const HISTORY_SIZE = 200;
const RECENT_DOMAINS = 5;

/** The visit in progress. Kept in storage.session so it survives worker eviction. */
interface OpenVisit {
  tabId: number;
  url: string;
  title: string;
  started_at_ms: number;
  timestamp: string;
}

const isTrackable = (url: string | undefined): url is string => !!url && /^https?:\/\//.test(url);

async function readOpenVisit(): Promise<OpenVisit | null> {
  const stored = await browser.storage.session.get(OPEN_VISIT_KEY);
  return (stored[OPEN_VISIT_KEY] as OpenVisit | undefined) ?? null;
}

async function recordVisit(store: VisitStore, open: OpenVisit, endedAtMs: number): Promise<void> {
  const elapsed = Math.round((endedAtMs - open.started_at_ms) / 1000);
  const durationSeconds = Math.min(MAX_VISIT_SECONDS, Math.max(0, elapsed));
  const domain = extractDomain(open.url);
  const history = await store.recent(HISTORY_SIZE);
  const session = await getActiveSession();
  const focusing = isFocusing(session);

  const verdict = await runCascade({ title: open.title, domain });
  const result = coordinate(
    {
      session_active: focusing,
      study_topic: focusing ? (session.topic ?? session.next_step) : null,
      current_url: open.url,
      current_title: open.title,
      current_domain: domain,
      time_on_current_seconds: durationSeconds,
      recent_domains: history.flatMap((v) => (v.domain ? [v.domain] : [])).slice(-RECENT_DOMAINS),
      historical_events: history.map((v) => ({
        domain: v.domain,
        duration_seconds: v.duration_seconds,
        timestamp: v.timestamp,
        is_distraction: v.classification === 'distraction',
      })),
    },
    verdict.title_score,
  );

  await store.put({
    url: open.url,
    domain,
    title: open.title,
    timestamp: open.timestamp,
    started_at_ms: open.started_at_ms,
    duration_seconds: durationSeconds,
    classification: result.context.classification,
    confidence: result.context.confidence,
    tier: verdict.tier,
    priors_version: PRIORS_VERSION,
    shadow_decision: result.decision,
    session_id: session?.id ?? null,
  });
}

export default defineBackground(() => {
  let store: Promise<VisitStore> | undefined;
  const getStore = () => (store ??= openVisitStore());

  // Tab events can arrive faster than a visit is recorded: handle them one at a time.
  let queue: Promise<void> = Promise.resolve();
  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(task).catch((error: unknown) => console.error('[adaptifocus]', error));
  };

  /** Close the open visit (if any) and start one for `tab` (null: nothing focused). */
  async function focus(tab: Browser.tabs.Tab | null): Promise<void> {
    const now = Date.now();
    const open = await readOpenVisit();
    const next = tab?.id !== undefined && isTrackable(tab.url) ? { id: tab.id, url: tab.url } : null;

    if (open && next && open.tabId === next.id && open.url === next.url) {
      // Same page; titles often arrive after the URL.
      if (tab?.title && tab.title !== open.title) {
        await browser.storage.session.set({ [OPEN_VISIT_KEY]: { ...open, title: tab.title } });
      }
      return;
    }
    if (open) await recordVisit(await getStore(), open, now);
    if (next) {
      const visit: OpenVisit = {
        tabId: next.id,
        url: next.url,
        title: tab?.title ?? '',
        started_at_ms: now,
        timestamp: localIsoTimestamp(now),
      };
      await browser.storage.session.set({ [OPEN_VISIT_KEY]: visit });
    } else {
      await browser.storage.session.remove(OPEN_VISIT_KEY);
    }
  }

  const getTab = async (tabId: number) => (await browser.tabs.get(tabId)) ?? null;

  // Registered synchronously so events that wake the worker are delivered.
  browser.tabs.onActivated.addListener(({ tabId }) => {
    enqueue(async () => focus(await getTab(tabId)));
  });

  browser.tabs.onUpdated.addListener((_tabId, change, tab) => {
    if (tab.active && (change.url || change.title)) enqueue(() => focus(tab));
  });

  browser.windows.onFocusChanged.addListener((windowId) => {
    enqueue(async () => {
      if (windowId === browser.windows.WINDOW_ID_NONE) {
        await sessions.presenceChanged('outside');
        return focus(null);
      }
      await sessions.presenceChanged('browser');
      const [tab] = await browser.tabs.query({ active: true, windowId });
      return focus(tab ?? null);
    });
  });

  browser.idle.setDetectionInterval(sessions.IDLE_SECONDS);
  browser.idle.onStateChanged.addListener((idle) => {
    enqueue(async () => {
      const now = Date.now();
      // Idle is reported IDLE_SECONDS after input stopped: backdate it.
      const since = idle === 'idle' ? now - sessions.IDLE_SECONDS * 1000 : now;
      await sessions.presenceChanged(await sessions.presenceNow(), now, since);
    });
  });

  // Sessions: alarms, restarts, notification buttons, requests from pages.
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === sessions.ALARM_DUE || alarm.name === sessions.ALARM_MINUTE) enqueue(() => sessions.tick());
  });
  browser.runtime.onStartup.addListener(() => enqueue(() => sessions.tick()));
  browser.notifications.onButtonClicked.addListener((id) => enqueue(() => sessions.notificationButton(id)));

  browser.runtime.onInstalled.addListener(({ reason }) => {
    enqueue(async () => {
      if (reason === 'install' && !(await getSettings()).onboarded) {
        await browser.tabs.create({ url: browser.runtime.getURL('/onboarding.html') });
      }
    });
  });

  // Only this extension's pages and scripts reach onMessage (others use onMessageExternal).
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const parsed = Request.safeParse(message);
    if (!parsed.success) return false;
    const reply = (response: Response) => sendResponse(response);
    // Run in the same queue as tab events so state changes never interleave.
    enqueue(() =>
      sessions.handle(parsed.data).then(
        (state) => reply({ ok: true, state }),
        (error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      ),
    );
    return true; // keeps the channel open for the async reply
  });

  omnibox(enqueue);
});
