// Port of backend/agents/coordinator.py: patterns → context → intervention.
import { CoordinatorInput, CoordinatorResult, type CoordinatorInputIn } from './contracts';
import { analyzeContext } from './context';
import { decideIntervention } from './intervention';
import { analyzePatterns } from './pattern';

/** `cascadeScore` is the title signal from runCascade; omitted, the regex signal is used. */
export function coordinate(input: CoordinatorInputIn, cascadeScore?: number): CoordinatorResult {
  const data = CoordinatorInput.parse(input);

  const patterns = analyzePatterns({ events: data.historical_events });

  const context = analyzeContext(
    {
      current_url: data.current_url,
      current_title: data.current_title || '',
      current_domain: data.current_domain,
      study_topic: data.study_topic,
      session_active: data.session_active,
      recent_domains: data.recent_domains,
    },
    cascadeScore,
  );

  // v2 passes the raw current_domain (not the one derived from the URL), so a
  // visit known only by URL always gets the default 0.5 domain risk.
  const decision = decideIntervention({
    context_result: context,
    pattern_result: patterns,
    time_on_current_seconds: data.time_on_current_seconds,
    current_domain: data.current_domain,
    session_active: data.session_active,
    total_distraction_seconds_today: data.total_distraction_seconds_today,
    interventions_today: data.interventions_today,
    user_compliance_rate: data.user_compliance_rate,
    recent_dismiss_streak: data.recent_dismiss_streak,
  });

  return CoordinatorResult.parse({ decision, context, patterns });
}
