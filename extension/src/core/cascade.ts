// Title-classification cascade. Tiers run in order and the first non-null
// verdict wins. Only the regex tier exists today, so behaviour equals v2; the
// embedding tier slots in ahead of it later and may abstain by returning null.
import { scoreTitleRegex } from './context';

export interface ClassifyInput {
  title: string;
  domain: string | null;
}

export interface Verdict {
  /** Which tier produced the verdict (stored with each visit). */
  tier: string;
  /** Title signal fed to analyzeContext: >0 study, <0 distraction, -2 adult. */
  title_score: number;
}

export type Tier = (input: ClassifyInput) => Verdict | null | Promise<Verdict | null>;

/** Terminal tier: never abstains. Exactly v2's regex title signal. */
export function regexTier(input: ClassifyInput): Verdict {
  return { tier: 'regex', title_score: scoreTitleRegex(input.title) };
}

export const DEFAULT_TIERS: readonly Tier[] = [regexTier];

export async function runCascade(input: ClassifyInput, tiers: readonly Tier[] = DEFAULT_TIERS): Promise<Verdict> {
  for (const tier of tiers) {
    const verdict = await tier(input);
    if (verdict) return verdict;
  }
  throw new Error('Cascade exhausted: the last tier must be terminal (regexTier)');
}
