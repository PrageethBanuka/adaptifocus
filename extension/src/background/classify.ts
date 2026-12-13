// One place that classifies a page, used when a visit closes and when the popup
// asks about the current tab. Order: the user's rules, then the cascade.
import { runCascade, type Verdict } from '../core/cascade';
import type { CoordinatorResult } from '../core/contracts';
import { coordinate } from '../core/coordinator';
import { extractDomain } from '../core/py';
import { applyRule, matchRule, type Rule } from '../core/rules';
import { isFocusing, type Session } from '../core/session';
import { getRules } from '../storage/rules';
import { getActiveSession } from '../storage/sessions';
import type { VisitStore } from '../storage/visits';

const HISTORY_SIZE = 200;
const RECENT_DOMAINS = 5;

export interface Classified {
  domain: string | null;
  result: CoordinatorResult;
  verdict: Verdict;
  rule: Rule | null;
  session: Session | null;
}

export async function classifyPage(
  page: { url: string; title: string },
  secondsOnPage: number,
  store: VisitStore,
): Promise<Classified> {
  const domain = extractDomain(page.url);
  const [history, session, rules] = await Promise.all([store.recent(HISTORY_SIZE), getActiveSession(), getRules()]);
  const focusing = isFocusing(session);

  const input = {
    current_url: page.url,
    current_title: page.title,
    current_domain: domain,
    time_on_current_seconds: secondsOnPage,
    session_active: focusing,
    study_topic: focusing ? (session.topic ?? session.next_step) : null,
    recent_domains: history.flatMap((v) => (v.domain ? [v.domain] : [])).slice(-RECENT_DOMAINS),
    historical_events: history.map((v) => ({
      domain: v.domain,
      duration_seconds: v.duration_seconds,
      timestamp: v.timestamp,
      is_distraction: v.classification === 'distraction',
    })),
  };

  const rule = matchRule(rules, domain, page.title);
  const verdict: Verdict = rule ? { tier: 'rule', title_score: 0 } : await runCascade({ title: page.title, domain });
  const base = coordinate(input, verdict.title_score);
  const result = rule
    ? applyRule(base, rule, {
        time_on_current_seconds: secondsOnPage,
        current_domain: domain,
        session_active: focusing,
      })
    : base;
  return { domain, result, verdict, rule, session };
}
