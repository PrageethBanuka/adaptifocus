import { describe, expect, it } from 'vitest';
import { regexTier, runCascade, type Tier } from '../src/core/cascade';
import { scoreTitleRegex } from '../src/core/context';

const input = { title: 'MIT linear algebra lecture', domain: 'youtube.com' };

describe('runCascade', () => {
  it('defaults to the regex tier, which matches the v2 title signal', async () => {
    const verdict = await runCascade(input);
    expect(verdict).toEqual({ tier: 'regex', title_score: scoreTitleRegex(input.title) });
    expect(verdict.title_score).toBeGreaterThan(0);
  });

  it('returns the first non-null verdict, sync or async, and skips the rest', async () => {
    const calls: string[] = [];
    const abstain: Tier = () => (calls.push('abstain'), null);
    const asyncHit: Tier = async () => (calls.push('async'), { tier: 'embedding', title_score: -0.8 });
    const never: Tier = () => (calls.push('never'), null);

    await expect(runCascade(input, [abstain, asyncHit, never, regexTier])).resolves.toEqual({
      tier: 'embedding',
      title_score: -0.8,
    });
    expect(calls).toEqual(['abstain', 'async']);
  });

  it('falls through abstaining tiers to the terminal regex tier', async () => {
    const abstain: Tier = async () => null;
    await expect(runCascade(input, [abstain, regexTier])).resolves.toMatchObject({ tier: 'regex' });
  });

  it('throws when no tier answers', async () => {
    await expect(runCascade(input, [() => null])).rejects.toThrow(/terminal/);
  });
});
