// The popup's "this page" card: classify the active tab now, the same way a
// visit is classified when it closes.
import { browser } from 'wxt/browser';
import type { Classification } from '../core/contracts';
import { titleKey } from '../core/rules';
import { openVisitStore, type VisitStore } from '../storage/visits';
import { classifyPage } from './classify';

export interface PageVerdict {
  domain: string;
  title: string;
  /** Lower-cased title without the site suffix, used for "just this page" rules. */
  title_key: string;
  classification: Classification;
  confidence: number;
  /** "rule" when the user's correction decided it. */
  tier: string;
  rule_id: string | null;
}

let store: Promise<VisitStore> | undefined;

export async function currentPage(now = Date.now()): Promise<PageVerdict | null> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.url || !/^https?:\/\//.test(tab.url)) return null;
  const open = (await browser.storage.session.get('openVisit')).openVisit as
    | { url: string; started_at_ms: number }
    | undefined;
  const seconds = open?.url === tab.url ? Math.max(0, Math.round((now - open.started_at_ms) / 1000)) : 0;
  const title = tab.title ?? '';
  const c = await classifyPage({ url: tab.url, title }, seconds, await (store ??= openVisitStore()));
  if (!c.domain) return null;
  return {
    domain: c.domain,
    title,
    title_key: titleKey(title),
    classification: c.result.context.classification,
    confidence: c.result.context.confidence,
    tier: c.verdict.tier,
    rule_id: c.rule?.id ?? null,
  };
}
