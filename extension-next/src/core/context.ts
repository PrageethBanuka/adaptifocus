// Port of backend/agents/context_agent.py (regex path; Gemini was removed).
import { ContextInput, ContextResult, type ContextInputIn } from './contracts';
import { ADULT_KEYWORDS, DISTRACTION_KEYWORDS, STUDY_KEYWORDS } from './keywords';
import { inPrior, lookupPrior } from './priors';
import { extractDomain, pyRound, pySplit, pySum } from './py';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'is', 'it', 'with', '-', '|', '—',
]);

const EXACT_SCORES = { adult: -2.0, study: 0.8, mixed: 0.0, distraction: -0.8 } as const;
const SUBDOMAIN_SCORES = { adult: -2.0, study: 0.6, mixed: 0.0, distraction: -0.6 } as const;

export function scoreDomain(domain: string | null): number {
  const match = lookupPrior(domain);
  if (!match) return 0.0;
  return (match.exact ? EXACT_SCORES : SUBDOMAIN_SCORES)[match.category];
}

/** The v2 title signal: -2 for adult keywords, otherwise ±0.2 per net keyword group, capped at 0.7. */
export function scoreTitleRegex(title: string): number {
  if (!title) return 0.0;
  if (ADULT_KEYWORDS.some((re) => re.test(title))) return -2.0;
  const studyHits = STUDY_KEYWORDS.filter((re) => re.test(title)).length;
  const distractionHits = DISTRACTION_KEYWORDS.filter((re) => re.test(title)).length;
  if (studyHits > distractionHits) return Math.min(0.7, studyHits * 0.2);
  if (distractionHits > studyHits) return Math.max(-0.7, distractionHits * -0.2);
  return 0.0;
}

export function topicRelevance(topic: string, title: string): number {
  const topicWords = new Set(pySplit(topic.toLowerCase()).filter((w) => !STOP_WORDS.has(w)));
  const titleWords = new Set(pySplit(title.toLowerCase()).filter((w) => !STOP_WORDS.has(w)));
  if (topicWords.size === 0) return 0.0;
  let overlap = 0;
  for (const word of topicWords) if (titleWords.has(word)) overlap += 1;
  return overlap / topicWords.size;
}

/** Recency-weighted mean over the last five domains: study +1, distraction -1, else 0. */
export function scoreTrajectory(recentDomains: readonly string[]): number {
  const scores = recentDomains
    .slice(-5)
    .map((d) => (inPrior('study', d) ? 1.0 : inPrior('distraction', d) ? -1.0 : 0.0));
  if (scores.length === 0) return 0.0;
  const weighted = pySum(scores.map((s, i) => s * (i + 1)));
  const maxWeight = (scores.length * (scores.length + 1)) / 2;
  return weighted / maxWeight;
}

/**
 * Classify the current page. `cascadeScore` is the cascade's verdict; it defaults
 * to the regex signal, which is exactly v2's behaviour.
 */
export function analyzeContext(input: ContextInputIn, cascadeScore?: number): ContextResult {
  const data = ContextInput.parse(input);
  const title = data.current_title || '';
  const domain = data.current_domain || extractDomain(data.current_url);
  const shownDomain = domain ?? 'None'; // Python f-string of None
  const { study_topic: studyTopic, session_active: sessionActive } = data;

  const reasons: string[] = [];
  const scores: number[] = [];

  // 1. Domain classification
  const domainScore = scoreDomain(domain);
  scores.push(domainScore);
  if (domainScore > 0) reasons.push(`Domain '${shownDomain}' is associated with study/productivity`);
  else if (domainScore < 0) reasons.push(`Domain '${shownDomain}' is typically a distraction`);

  // 2. Title signal
  const titleScore = cascadeScore ?? scoreTitleRegex(title);
  scores.push(titleScore);
  // v2 skipped these reasons when the previous reason contained "AI" (its LLM path).
  const aiHandled = reasons.at(-1)?.includes('AI') ?? false;
  if (!aiHandled) {
    if (titleScore > 0) reasons.push('Page title contains study-related keywords');
    else if (titleScore < 0) reasons.push('Page title contains distraction-related keywords');
  }

  // 3. Title can flip the domain classification
  if (domainScore <= 0 && titleScore > 0) {
    scores.push(1.0 + titleScore);
    reasons.push(`Study content detected on '${shownDomain}' — title suggests academic use`);
  } else if (domainScore >= 0 && titleScore < 0) {
    scores.push(-0.8 + titleScore);
    reasons.push(`Distraction content detected on '${shownDomain}' — title suggests non-academic use`);
  }

  // 4. Topic relevance
  let relevance = 0.0;
  if (studyTopic && title) {
    relevance = topicRelevance(studyTopic, title);
    if (relevance > 0.3) {
      scores.push(domainScore < 0 ? 0.8 : 0.5);
      reasons.push(`Page is relevant to study topic '${studyTopic}'`);
    }
  }

  // 5. Session context
  if (sessionActive) {
    if (domainScore < 0 && titleScore <= 0) {
      scores.push(-0.3);
      reasons.push('Distraction detected during an active study session');
    } else if (domainScore === 0.0 && titleScore >= 0) {
      scores.push(0.3);
      reasons.push('Neutral activity assumed productive during an active study session');
    }
  }

  // 6. Recent browsing trajectory
  const trajectory = scoreTrajectory(data.recent_domains);
  if (Math.abs(trajectory) > 0.1) {
    if (domainScore === 0.0 && titleScore === 0.0) {
      // Nothing else to go on (unknown domain, no title signal): rely on trajectory
      if (trajectory > 0) {
        scores.push(1.0);
        reasons.push('User transitioned to this neutral site directly from study sites');
      } else {
        scores.push(-1.0);
        reasons.push('User transitioned to this neutral site directly from distraction sites');
      }
    } else {
      scores.push(trajectory * 0.5);
      reasons.push(
        trajectory < 0
          ? 'Recent browsing trend is shifting toward distractions'
          : 'Recent browsing trend is focused on study content',
      );
    }
  }

  // Aggregate
  const isAdult = domainScore <= -2.0 || titleScore <= -2.0;
  let contextScore: number;
  let classification: ContextResult['classification'];
  let confidence: number;
  if (isAdult) {
    contextScore = -1.0;
    classification = 'distraction';
    confidence = 1.0;
    if (!reasons.includes('Explicit/adult content detected')) reasons.push('Explicit/adult content detected');
  } else {
    contextScore = Math.max(-1.0, Math.min(1.0, pySum(scores) / Math.max(scores.length, 1)));
    classification = contextScore >= 0.2 ? 'study' : contextScore <= -0.2 ? 'distraction' : 'neutral';
    confidence = Math.min(1.0, Math.abs(contextScore) * 1.5);
  }

  return ContextResult.parse({
    classification,
    confidence: pyRound(confidence, 3),
    topic_relevance: pyRound(relevance, 3),
    context_score: pyRound(contextScore, 3),
    reasons,
    is_adult: isAdult,
  });
}
