// Port of backend/agents/intervention_agent.py (thresholds from backend/config.py).
import { InterventionInput, InterventionProposal, type InterventionInputIn } from './contracts';

export const THRESHOLDS = { nudge: 30, warn: 120, soft_block: 300, hard_block: 600 } as const;

const NUDGE_MESSAGES = [
  "📚 Gentle reminder — you're in a study session. Ready to refocus?",
  '💡 Quick check-in: Is this helping you with your study goal?',
  '🎯 You started a focused session. Want to get back on track?',
];
const WARN_MESSAGES = [
  "⚠️ You've been on a distracting site for {duration}. Your focus score is dropping.",
  '📉 Focus alert: {duration} on non-study content. Your study session goal is at risk.',
];
const SOFT_BLOCK_MESSAGES = [
  '🛑 Extended distraction detected ({duration}). Take a breath — this page will be accessible in 15 seconds if you choose.',
  "⏸️ Focus pause: You've spent {duration} away from your study topic. Continuing in 15 seconds...",
];
const HARD_BLOCK_MESSAGES = [
  "🚫 Maximum distraction threshold reached ({duration}). This site is blocked for the remainder of your study session. Click 'Override' if you genuinely need access.",
];

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

const pick = (messages: readonly string[], index: number, duration: string): string =>
  (messages[index % messages.length] ?? '').replace('{duration}', duration);

export function decideIntervention(input: InterventionInputIn): InterventionProposal {
  const data = InterventionInput.parse(input);
  const context = data.context_result;
  const time = data.time_on_current_seconds;

  if (context.is_adult) {
    return InterventionProposal.parse({
      should_intervene: true,
      level: 'hard_block',
      message: 'Explicit content is blocked. Please maintain focus on your studies.',
      urgency: 1.0,
      cooldown_seconds: 10,
    });
  }

  const none = (cooldown: number) =>
    InterventionProposal.parse({ should_intervene: false, level: 'none', message: '', urgency: 0.0, cooldown_seconds: cooldown });

  if (context.classification !== 'distraction' || context.confidence < 0.3) return none(30);

  // Unknown (or null) domains default to 0.5 risk, as dict.get(domain, 0.5) does.
  const risks = data.pattern_result.domain_risk_scores;
  const domain = data.current_domain;
  const domainRisk = domain !== null && Object.hasOwn(risks, domain) ? (risks[domain] ?? 0.5) : 0.5;

  // Higher-risk domains get tighter thresholds.
  const riskMultiplier = Math.max(0.5, 1.0 - domainRisk * 0.5);
  let nudge = Math.trunc(THRESHOLDS.nudge * riskMultiplier);
  let warn = Math.trunc(THRESHOLDS.warn * riskMultiplier);
  let soft = Math.trunc(THRESHOLDS.soft_block * riskMultiplier);
  let hard = Math.trunc(THRESHOLDS.hard_block * riskMultiplier);
  const scale = (factor: number) => {
    nudge = Math.trunc(nudge * factor);
    warn = Math.trunc(warn * factor);
    soft = Math.trunc(soft * factor);
    hard = Math.trunc(hard * factor);
  };

  if (data.session_active) scale(0.7);

  // Repeated dismissals escalate sooner; compliant users get more slack.
  if (data.recent_dismiss_streak >= 3) {
    scale(Math.max(0.4, 1.0 - data.recent_dismiss_streak * 0.15));
  } else if (data.user_compliance_rate > 0.7) {
    scale(1.0 + (data.user_compliance_rate - 0.7));
  }

  const duration = formatDuration(time);
  const n = data.interventions_today;
  const intervene = (level: InterventionProposal['level'], message: string, urgency: number, cooldown: number) =>
    InterventionProposal.parse({ should_intervene: true, level, message, urgency, cooldown_seconds: cooldown });

  if (time >= hard) return intervene('hard_block', pick(HARD_BLOCK_MESSAGES, n, duration), 1.0, 0);
  if (time >= soft) return intervene('soft_block', pick(SOFT_BLOCK_MESSAGES, n, duration), 0.8, 15);
  if (time >= warn) return intervene('warn', pick(WARN_MESSAGES, n, duration), 0.6, 30);
  if (time >= nudge) return intervene('nudge', pick(NUDGE_MESSAGES, n, duration), 0.3, 60);
  return none(Math.max(5, nudge - time));
}
