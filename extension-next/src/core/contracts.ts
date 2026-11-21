// Port of backend/agents/contracts.py. Field names stay snake_case so golden
// vectors and (later) server payloads map one to one. Each schema doubles as
// a type: `ContextResult` is the parsed shape, `ContextResultIn` what callers pass.
import { z } from 'zod';

const count = z.int().min(0);
const unit = z.number().min(0).max(1);
const optionalText = z.string().nullable().default(null);
const strings = z.array(z.string()).default(() => []);

export const Classification = z.enum(['study', 'distraction', 'neutral']);
export type Classification = z.output<typeof Classification>;

export const InterventionLevel = z.enum(['none', 'nudge', 'warn', 'soft_block', 'hard_block']);
export type InterventionLevel = z.output<typeof InterventionLevel>;

export const BrowsingEventInput = z.strictObject({
  url: optionalText,
  domain: optionalText,
  title: optionalText,
  duration_seconds: count.default(0),
  timestamp: optionalText,
  is_distraction: z.boolean().default(false),
  category: optionalText,
});
export type BrowsingEventInput = z.output<typeof BrowsingEventInput>;

export const ContextInput = z.strictObject({
  current_url: optionalText,
  current_title: z.string().default(''),
  current_domain: optionalText,
  study_topic: optionalText,
  session_active: z.boolean().default(false),
  recent_domains: strings,
});
export type ContextInput = z.output<typeof ContextInput>;
export type ContextInputIn = z.input<typeof ContextInput>;

export const PatternInput = z.strictObject({
  events: z.array(BrowsingEventInput).default(() => []),
});
export type PatternInputIn = z.input<typeof PatternInput>;

export const PatternFinding = z.strictObject({
  type: z.string(),
  description: z.string(),
  confidence: unit,
  data: z.record(z.string(), z.unknown()).default(() => ({})),
});
export type PatternFinding = z.output<typeof PatternFinding>;

export const PatternResult = z.strictObject({
  patterns: z.array(PatternFinding).default(() => []),
  /** Keys are hours "0".."23" (Python int keys after JSON). */
  hourly_vulnerability: z.record(z.string(), z.number()).default(() => ({})),
  domain_risk_scores: z.record(z.string(), z.number()).default(() => ({})),
  distraction_chains: z.array(z.array(z.string())).default(() => []),
});
export type PatternResult = z.output<typeof PatternResult>;
export type PatternResultIn = z.input<typeof PatternResult>;

export const ContextResult = z.strictObject({
  classification: Classification,
  confidence: unit,
  topic_relevance: unit.default(0),
  context_score: z.number().min(-1).max(1).default(0),
  reasons: strings,
  is_adult: z.boolean().default(false),
});
export type ContextResult = z.output<typeof ContextResult>;
export type ContextResultIn = z.input<typeof ContextResult>;

export const InterventionInput = z.strictObject({
  context_result: ContextResult,
  pattern_result: PatternResult,
  time_on_current_seconds: count.default(0),
  current_domain: optionalText,
  session_active: z.boolean().default(false),
  total_distraction_seconds_today: count.default(0),
  interventions_today: count.default(0),
  user_compliance_rate: unit.default(0.5),
  recent_dismiss_streak: count.default(0),
});
export type InterventionInputIn = z.input<typeof InterventionInput>;

export const InterventionProposal = z.strictObject({
  should_intervene: z.boolean(),
  level: InterventionLevel,
  message: z.string().default(''),
  urgency: unit,
  cooldown_seconds: count,
});
export type InterventionProposal = z.output<typeof InterventionProposal>;

export const CoordinatorInput = z.strictObject({
  current_url: optionalText,
  current_title: optionalText,
  current_domain: optionalText,
  time_on_current_seconds: count.default(0),
  study_topic: optionalText,
  session_active: z.boolean().default(false),
  session_id: z.int().nullable().default(null),
  recent_domains: strings,
  historical_events: z.array(BrowsingEventInput).default(() => []),
  total_distraction_seconds_today: count.default(0),
  interventions_today: count.default(0),
  user_compliance_rate: unit.default(0.5),
  recent_dismiss_streak: count.default(0),
});
export type CoordinatorInputIn = z.input<typeof CoordinatorInput>;

export const CoordinatorResult = z.strictObject({
  decision: InterventionProposal,
  context: ContextResult,
  patterns: PatternResult,
});
export type CoordinatorResult = z.output<typeof CoordinatorResult>;
