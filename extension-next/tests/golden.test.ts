import { describe, expect, it } from 'vitest';
import { analyzeContext } from '../src/core/context';
import { coordinate } from '../src/core/coordinator';
import { decideIntervention } from '../src/core/intervention';
import { analyzePatterns } from '../src/core/pattern';
import { PRIORS_VERSION } from '../src/core/priors';
import { asJson, KNOWN_DIFFS, SUITES, type SuiteName } from './golden/load';

const RUNNERS: Record<SuiteName, (input: never) => unknown> = {
  context: analyzeContext,
  pattern: analyzePatterns,
  intervention: decideIntervention,
  coordinator: coordinate,
};

describe.each(Object.keys(SUITES) as SuiteName[])('golden %s', (name) => {
  const { meta, cases } = SUITES[name];
  const knownDiffs = KNOWN_DIFFS[name] ?? {};
  const run = RUNNERS[name] as (input: unknown) => unknown;

  it('was generated with the current priors', () => {
    expect(meta.priors_version).toBe(PRIORS_VERSION);
    expect(cases).toHaveLength(meta.count);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s', (id, c) => {
    const actual = asJson(run(c.input));
    if (id in knownDiffs) {
      expect(actual, `known diff no longer differs: ${knownDiffs[id]}`).not.toEqual(c.expected);
    } else {
      expect(actual).toEqual(c.expected);
    }
  });
});
