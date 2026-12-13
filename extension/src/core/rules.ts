// The user's corrections. A rule beats every classifier tier: if someone says a
// page is study, it is study. A page rule (one page title) beats a site rule.
import { z } from 'zod';
import { Classification, type ContextResult, type CoordinatorResult, type InterventionInputIn } from './contracts';
import { decideIntervention } from './intervention';

export const Rule = z.object({
  id: z.string(),
  /** Domain as extractDomain gives it (no www.), matched exactly or as a parent of subdomains. */
  domain: z.string().min(1),
  /** titleKey() of the one page this rule is for; null for the whole site. */
  title_key: z.string().min(1).nullable(),
  label: Classification,
  created_at_ms: z.number(),
});
export type Rule = z.output<typeof Rule>;

const domainMatches = (rule: string, domain: string) => domain === rule || domain.endsWith(`.${rule}`);

/** The most specific rule for this page, or null. Newer rules win ties. */
export function matchRule(rules: readonly Rule[], domain: string | null, title: string): Rule | null {
  if (!domain) return null;
  const key = titleKey(title);
  let best: Rule | null = null;
  let bestScore = -1;
  for (const rule of rules) {
    if (!domainMatches(rule.domain, domain)) continue;
    if (rule.title_key !== null && rule.title_key !== key) continue;
    // Page rules first, then the longest (most specific) domain, then the newest.
    const score = (rule.title_key ? 1e6 : 0) + rule.domain.length * 1e3;
    if (score > bestScore || (score === bestScore && best && rule.created_at_ms > best.created_at_ms)) {
      best = rule;
      bestScore = score;
    }
  }
  return best;
}

/** A short, stable phrase from a title for a page rule: the title minus the site suffix. */
export function titleKey(title: string): string {
  return title
    .replace(/\s+[-–—|·]\s+[^-–—|·]+$/, '')
    .trim()
    .toLowerCase()
    .slice(0, 80);
}

const SCORE = { study: 1, neutral: 0, distraction: -1 } as const;

/** Replace the classification with the user's label and decide again from it. */
export function applyRule(
  result: CoordinatorResult,
  rule: Rule,
  input: Omit<InterventionInputIn, 'context_result' | 'pattern_result'>,
): CoordinatorResult {
  const context: ContextResult = {
    classification: rule.label,
    confidence: 1,
    topic_relevance: result.context.topic_relevance,
    context_score: SCORE[rule.label],
    reasons: [rule.title_key ? 'You labelled this page' : 'You labelled this site'],
    is_adult: false,
  };
  const decision = decideIntervention({ ...input, context_result: context, pattern_result: result.patterns });
  return { ...result, context, decision };
}
