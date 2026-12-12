// Port of backend/agents/pattern_agent.py. Distraction membership uses the
// unified priors (exact match), so youtube/reddit/twitter/x count as "mixed".
import {
  PatternInput,
  PatternResult,
  type BrowsingEventInput,
  type PatternFinding,
  type PatternInputIn,
} from './contracts';
import { inPrior } from './priors';
import { extractDomain, hourFromIso, pyRound, pySum } from './py';

const LONG_DWELL_SECONDS = 120;

const domainOf = (ev: BrowsingEventInput): string | null => ev.domain || extractDomain(ev.url);

const isDistraction = (ev: BrowsingEventInput, domain: string | null): boolean =>
  ev.is_distraction || inPrior('distraction', domain);

/** Stable sort, highest first (Python `sorted(..., reverse=True)` / `Counter.most_common`). */
const byValueDesc = <K>(entries: [K, number][]): [K, number][] =>
  [...entries].sort((a, b) => b[1] - a[1]);

function hourlyVulnerability(events: readonly BrowsingEventInput[]): Record<string, number> {
  const total = new Map<number, number>();
  const distracted = new Map<number, number>();
  for (const ev of events) {
    const hour = hourFromIso(ev.timestamp);
    if (hour === null) continue;
    const dur = Math.max(0, ev.duration_seconds);
    total.set(hour, (total.get(hour) ?? 0) + dur);
    if (isDistraction(ev, domainOf(ev))) distracted.set(hour, (distracted.get(hour) ?? 0) + dur);
  }
  const result: Record<string, number> = {};
  for (let h = 0; h < 24; h++) {
    const t = total.get(h) ?? 0;
    result[h] = t > 0 ? pyRound((distracted.get(h) ?? 0) / t, 3) : 0.0;
  }
  return result;
}

function domainRisks(events: readonly BrowsingEventInput[]): [string, number][] {
  const totals = new Map<string, { total: number; distracted: number }>();
  for (const ev of events) {
    const domain = domainOf(ev);
    if (!domain) continue;
    const dur = Math.max(0, ev.duration_seconds);
    const entry = totals.get(domain) ?? { total: 0, distracted: 0 };
    entry.total += dur;
    if (isDistraction(ev, domain)) entry.distracted += dur;
    totals.set(domain, entry);
  }
  const risks: [string, number][] = [];
  for (const [domain, { total, distracted }] of totals) {
    if (total > 0) risks.push([domain, pyRound(distracted / total, 3)]);
  }
  return byValueDesc(risks);
}

function mostCommon(counter: Map<string, number>, n: number): [string[], number][] {
  return byValueDesc([...counter]).slice(0, n).map(([key, c]) => [JSON.parse(key) as string[], c]);
}

function distractionChains(events: readonly BrowsingEventInput[]): string[][] {
  const sequence: string[] = [];
  for (const ev of events) {
    const domain = domainOf(ev);
    if (domain && isDistraction(ev, domain)) sequence.push(domain);
  }
  if (sequence.length < 2) return [];

  const bigrams = new Map<string, number>();
  const trigrams = new Map<string, number>();
  const bump = (counter: Map<string, number>, gram: string[]) => {
    const key = JSON.stringify(gram);
    counter.set(key, (counter.get(key) ?? 0) + 1);
  };
  for (let i = 0; i + 1 < sequence.length; i++) {
    const pair = sequence.slice(i, i + 2);
    if (pair[0] !== pair[1]) bump(bigrams, pair); // ignore self-loops
  }
  for (let i = 0; i + 2 < sequence.length; i++) {
    const triple = sequence.slice(i, i + 3);
    if (new Set(triple).size > 1) bump(trigrams, triple);
  }

  const chains: string[][] = [];
  for (const [triple, c] of mostCommon(trigrams, 5)) if (c >= 2) chains.push(triple);
  for (const [pair, c] of mostCommon(bigrams, 5)) if (c >= 3) chains.push(pair);
  return chains;
}

function longDwells(events: readonly BrowsingEventInput[]): [string, number][] {
  const durations = new Map<string, number[]>();
  for (const ev of events) {
    const domain = domainOf(ev);
    if (domain && isDistraction(ev, domain)) {
      const list = durations.get(domain) ?? [];
      list.push(Math.max(0, ev.duration_seconds));
      durations.set(domain, list);
    }
  }
  const dwells: [string, number][] = [];
  for (const [domain, list] of durations) {
    const avg = list.reduce((a, b) => a + b, 0) / list.length;
    if (avg >= LONG_DWELL_SECONDS) dwells.push([domain, pyRound(avg)]);
  }
  return byValueDesc(dwells);
}

export function analyzePatterns(input: PatternInputIn): PatternResult {
  const { events } = PatternInput.parse(input);
  if (events.length === 0) return PatternResult.parse({});

  const patterns: PatternFinding[] = [];

  const hourly = hourlyVulnerability(events);
  const vulnerableHours = Object.keys(hourly)
    .map(Number)
    .filter((h) => (hourly[h] ?? 0) > 0.5);
  if (vulnerableHours.length > 0) {
    const scores = vulnerableHours.map((h) => hourly[h] ?? 0);
    patterns.push({
      type: 'time_vulnerability',
      description: `High distraction risk during hours: ${vulnerableHours.map((h) => `${h}:00`).join(', ')}`,
      confidence: pyRound(pySum(scores) / scores.length, 3),
      data: { vulnerable_hours: vulnerableHours },
    });
  }

  const risks = domainRisks(events);
  const highRisk = risks.filter(([, score]) => score > 0.6);
  if (highRisk.length > 0) {
    patterns.push({
      type: 'high_risk_domains',
      description: `These domains consistently lead to extended distraction: ${highRisk
        .slice(0, 5)
        .map(([d]) => d)
        .join(', ')}`,
      confidence: pyRound(pySum(highRisk.map(([, s]) => s)) / highRisk.length, 3),
      data: Object.fromEntries(highRisk.slice(0, 10)),
    });
  }

  const chains = distractionChains(events);
  const [firstChain] = chains;
  if (firstChain) {
    patterns.push({
      type: 'distraction_chain',
      description: `Common distraction sequences detected: ${firstChain.join(' → ')}`,
      confidence: 0.7,
      data: { chains: chains.slice(0, 5) },
    });
  }

  const dwells = longDwells(events);
  if (dwells.length > 0) {
    patterns.push({
      type: 'long_dwell',
      description: `Excessive time on distracting sites: ${dwells
        .slice(0, 3)
        .map(([d, s]) => `${d} (${s}s avg)`)
        .join(', ')}`,
      confidence: 0.8,
      data: { domains: Object.fromEntries(dwells.slice(0, 10)) },
    });
  }

  return PatternResult.parse({
    patterns,
    hourly_vulnerability: hourly,
    domain_risk_scores: Object.fromEntries(risks),
    distraction_chains: chains,
  });
}
