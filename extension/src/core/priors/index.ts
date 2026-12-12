import priors from './domain-priors.json';

export type PriorCategory = 'study' | 'mixed' | 'distraction' | 'adult';

/** Precedence used by context_agent._score_domain: exact matches first, then subdomains. */
const PRECEDENCE: readonly PriorCategory[] = ['adult', 'study', 'mixed', 'distraction'];

const SETS: Record<PriorCategory, ReadonlySet<string>> = {
  study: new Set(priors.study),
  mixed: new Set(priors.mixed),
  distraction: new Set(priors.distraction),
  adult: new Set(priors.adult),
};

export const PRIORS_VERSION: string = priors.version;

export interface PriorMatch {
  category: PriorCategory;
  /** false when only a parent domain matched (`m.youtube.com` → `youtube.com`). */
  exact: boolean;
}

/** Exact membership, as the agents' `domain in SET` checks (no case folding). */
export function inPrior(category: PriorCategory, domain: string | null): boolean {
  return domain !== null && SETS[category].has(domain);
}

export function lookupPrior(domain: string | null): PriorMatch | null {
  if (!domain) return null;
  for (const category of PRECEDENCE) {
    if (SETS[category].has(domain)) return { category, exact: true };
  }
  for (const category of PRECEDENCE) {
    for (const parent of SETS[category]) {
      if (domain.endsWith(`.${parent}`)) return { category, exact: false };
    }
  }
  return null;
}
