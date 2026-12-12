// The unified priors are the only intended behaviour change from v2. Every case
// where `expected` (unified priors) differs from `expected_v2` (agents as-is)
// must involve one of the domains whose category was deliberately unified.
import { describe, expect, it } from 'vitest';
import { extractDomain } from '../src/core/py';
import { lookupPrior } from '../src/core/priors';
import { SUITES, type SuiteName } from './golden/load';

const NOW_MIXED = ['youtube.com', 'reddit.com', 'twitter.com', 'x.com'];
const NOW_DISTRACTION = ['disneyplus.com', 'primevideo.com'];
const UNIFIED = new Set([...NOW_MIXED, ...NOW_DISTRACTION]);

/** Every domain an agent input mentions, directly or via a URL, at any depth. */
function domainsIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) domainsIn(item, found);
  } else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if ((key === 'domain' || key === 'current_domain') && typeof v === 'string') found.add(v);
      else if ((key === 'url' || key === 'current_url') && typeof v === 'string') {
        const domain = extractDomain(v);
        if (domain) found.add(domain);
      } else if (key === 'recent_domains' && Array.isArray(v)) {
        for (const d of v) if (typeof d === 'string') found.add(d);
      } else domainsIn(v, found);
    }
  }
  return found;
}

describe('priors diff vs v2', () => {
  it('unified domains carry their intended category', () => {
    for (const d of NOW_MIXED) expect(lookupPrior(d)).toEqual({ category: 'mixed', exact: true });
    for (const d of NOW_DISTRACTION) expect(lookupPrior(d)).toEqual({ category: 'distraction', exact: true });
  });

  const changed = (Object.keys(SUITES) as SuiteName[]).flatMap((suite) =>
    SUITES[suite].cases
      .filter((c) => JSON.stringify(c.expected) !== JSON.stringify(c.expected_v2))
      .map((c) => ({ suite, ...c })),
  );

  it('the unification changes some outcomes (the test has teeth)', () => {
    expect(changed.length).toBeGreaterThan(0);
  });

  it.each(changed.map((c) => [`${c.suite}/${c.id}`, c] as const))('%s involves a unified domain', (_, c) => {
    const involved = [...domainsIn(c.input)].filter((d) => UNIFIED.has(d));
    expect(involved.length).toBeGreaterThan(0);
  });
});
