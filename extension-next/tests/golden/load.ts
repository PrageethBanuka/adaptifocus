import contextRaw from './context.json?raw';
import coordinatorRaw from './coordinator.json?raw';
import interventionRaw from './intervention.json?raw';
import patternRaw from './pattern.json?raw';

export interface GoldenCase {
  id: string;
  input: Record<string, unknown>;
  expected: unknown;
  expected_v2: unknown;
}

export interface GoldenSuite {
  meta: { suite: string; git_sha: string; priors_version: string; count: number };
  cases: GoldenCase[];
}

export const SUITES = {
  context: JSON.parse(contextRaw) as GoldenSuite,
  pattern: JSON.parse(patternRaw) as GoldenSuite,
  intervention: JSON.parse(interventionRaw) as GoldenSuite,
  coordinator: JSON.parse(coordinatorRaw) as GoldenSuite,
};

export type SuiteName = keyof typeof SUITES;

/** JSON round trip: drops -0 and undefined, the way the Python side serialised. */
export const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/**
 * Cases where the TS port knowingly differs from Python. Each entry must really
 * differ (the golden test checks), so the list cannot go stale.
 */
export const KNOWN_DIFFS: Partial<Record<SuiteName, Record<string, string>>> = {
  context: {
    'nonascii-o-umlaut-prefix': 'JS \\b is ASCII-only: "Ölecture" has a boundary before "l" in JS, not in Python',
    'nonascii-cjk-adjacent': 'JS \\b is ASCII-only: "数学lecture" has a boundary before "l" in JS, not in Python',
    'nonascii-long-s': 'Python IGNORECASE folds "ſ" (U+017F) to "s"; JS without the u flag does not',
  },
};
