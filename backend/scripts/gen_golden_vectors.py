"""Generate golden vectors for the extension-next TypeScript port of the agents.

Runs the Python agents (the reference implementation) on deterministic inputs
(hand-picked edge cases plus a seeded grid) and writes one JSON file per suite
to extension-next/tests/golden/. Each case carries two outputs:

    expected     agents with the unified domain priors monkeypatched in
                 (extension-next/src/core/priors/domain-priors.json)
    expected_v2  agents exactly as they are in this checkout

Output is deterministic: no timestamps, fixed seeds, one case per line.

Usage (from backend/):  python scripts/gen_golden_vectors.py
"""

from __future__ import annotations

import contextlib
import json
import os
import random
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Iterator

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
PRIORS_PATH = REPO / "extension-next" / "src" / "core" / "priors" / "domain-priors.json"
OUT_DIR = REPO / "extension-next" / "tests" / "golden"
SEED = 20261121

# Gemini must never be reachable from the reference run.
os.environ.pop("GEMINI_API_KEY", None)
sys.path.insert(0, str(BACKEND))

import agents.context_agent as context_agent  # noqa: E402
import agents.pattern_agent as pattern_agent  # noqa: E402
from agents.context_agent import ContextAgent  # noqa: E402
from agents.coordinator import CoordinatorAgent  # noqa: E402
from agents.intervention_agent import InterventionAgent  # noqa: E402
from agents.pattern_agent import PatternAgent  # noqa: E402

context_agent.genai = None

PRIORS: dict[str, Any] = json.loads(PRIORS_PATH.read_text())


@contextlib.contextmanager
def unified_priors() -> Iterator[None]:
    """Swap the module-level domain sets for the unified priors."""
    targets = [
        (context_agent, "STUDY_DOMAINS", "study"),
        (context_agent, "MIXED_DOMAINS", "mixed"),
        (context_agent, "DISTRACTION_DOMAINS", "distraction"),
        (context_agent, "ADULT_DOMAINS", "adult"),
        (pattern_agent, "DISTRACTION_DOMAINS", "distraction"),
    ]
    saved = [(module, attr, getattr(module, attr)) for module, attr, _ in targets]
    for module, attr, key in targets:
        setattr(module, attr, set(PRIORS[key]))
    try:
        yield
    finally:
        for module, attr, value in saved:
            setattr(module, attr, value)


# ── Vocabulary ────────────────────────────────────────────────────────────────

DOMAINS = [
    "github.com", "stackoverflow.com", "arxiv.org", "docs.google.com", "coursera.org",
    "ocw.mit.edu", "cs.stanford.edu", "www.github.com", "notion.so",
    "youtube.com", "m.youtube.com", "reddit.com", "old.reddit.com", "twitter.com",
    "x.com", "medium.com", "quora.com",
    "facebook.com", "instagram.com", "tiktok.com", "netflix.com", "twitch.tv",
    "disneyplus.com", "primevideo.com", "www.primevideo.com", "9gag.com",
    "pornhub.com", "cdn.xvideos.com",
    "example.com", "news.ycombinator.com", "en.wikipedia.org", "fakegithub.com",
    "GitHub.com", "mail.google.com",
]
CHAIN_DOMAINS = [
    "youtube.com", "reddit.com", "twitter.com", "x.com", "netflix.com",
    "instagram.com", "disneyplus.com", "primevideo.com", "tiktok.com",
]
URLS = [
    "https://www.youtube.com/watch?v=abc", "https://m.youtube.com/shorts/1",
    "http://WWW.GitHub.com:8080/user/repo", "https://user:pw@reddit.com/r/python",
    "https://www.netflix.com/browse", "https://www.disneyplus.com/home",
    "https://www.primevideo.com/detail/1", "https://docs.google.com/document/d/1",
    "https://x.com/home", "https://twitter.com/someone", "https://example.com/a?b=c#d",
    "youtube.com/watch?v=1", "localhost:8000/x", "about:blank", "file:///Users/x/notes.txt",
    "chrome://newtab/", "https://www./x", "HTTPS://WWW.X.COM", "https://x.com:abc/",
    " https://GitHub.com/", "http://[::1]:8000/", "http://[::1", "http://[1.2.3.4]/",
    "https://a@b@WWW.Reddit.com:9/", "http://exa mple.com/", "", "https://pornhub.com/",
]
TITLES = [
    "", "Introduction to Algorithms - Lecture 1", "MIT 6.006 Fall 2011",
    "CS 229 Machine Learning notes", "How to code a REST API in Python",
    "C++ templates explained", "React tutorial for beginners", "Funny reaction compilation",
    "Minecraft lets play episode 5", "Cat videos compilation", "Best laptop deals sale",
    "Jujutsu Kaisen season 2 episode 3 sub", "Movie trailer review", "Linear algebra lecture",
    "Statistics exam review", "Python documentation", "Home", "Inbox (3)",
    "NSFW compilation", "Sex education biology lecture", "Essex weather",
    "AI news this week", "Learn Rust", "Database system design interview",
    "Gameplay walkthrough part 1", "Unboxing the new phone", "Physics homework help",
    "viral memes 2026", "Shorts", "The theory of everything", "Netflix",
    "Research paper on neural networks", "podcast episode 12",
]
TOPICS = [None, "", "linear algebra", "machine learning", "python", "the of and", "cat videos"]
TIMESTAMPS = [
    None, "", "2026-01-05T09:15:00", "2026-01-05T14:30:00", "2026-01-05T14:59:59",
    "2026-01-05T15:00:00+05:30", "2026-01-05T15:30:00Z", "2026-01-05 22:10:00",
    "2026-01-05T23:59:59.123", "2026-01-06T00:05:00-08:00", "2026-01-06",
    "2026-01-06T07", "2026-01-06T07:45", "2026-01-06T24:00:00", "2026-13-01T10:00:00",
    "2026-02-29T10:00:00", "2024-02-29T10:00:00", "not a date", "10:30",
    "2026-01-05T25:00:00", "2026-01-05T10:30:00,5", "2026-01-05T10:30:00.1234567",
    "2026-01-05T11:00:00+0530", "2026-01-05T11:00:00+05",
]
DURATIONS = [0, 5, 30, 60, 119, 120, 121, 122, 300, 600, 1800]


# ── Cases ────────────────────────────────────────────────────────────────────

def context_cases(rng: random.Random) -> list[tuple[str, dict]]:
    study_trail = ["github.com", "arxiv.org", "stackoverflow.com"]
    distraction_trail = ["netflix.com", "tiktok.com", "instagram.com"]
    cases: list[tuple[str, dict]] = [
        ("empty", {}),
        ("title-only-study", {"current_title": "Introduction to Algorithms lecture"}),
        ("title-only-distraction", {"current_title": "Funny cat compilation"}),
        ("mixed-distraction-title-study-trail",
         {"current_domain": "youtube.com", "current_title": "Funny cat compilation",
          "recent_domains": study_trail}),
        ("mixed-no-title-study-trail",
         {"current_domain": "youtube.com", "recent_domains": study_trail}),
        ("unknown-distraction-trail",
         {"current_domain": "example.com", "recent_domains": distraction_trail}),
        ("study-domain-distraction-trail",
         {"current_domain": "github.com", "recent_domains": distraction_trail}),
        ("adult-domain", {"current_domain": "pornhub.com"}),
        ("adult-subdomain-study-title", {"current_domain": "cdn.pornhub.com", "current_title": "lecture"}),
        ("adult-title", {"current_domain": "github.com", "current_title": "NSFW compilation"}),
        ("adult-title-sex-education", {"current_title": "Sex education biology lecture"}),
        ("study-subdomain", {"current_domain": "cs.stanford.edu"}),
        ("distraction-subdomain", {"current_domain": "www.netflix.com", "current_title": "Home"}),
        ("suffix-trap", {"current_domain": "fakegithub.com", "current_title": "Home"}),
        ("uppercase-domain-is-raw", {"current_domain": "GitHub.com"}),
        ("www-domain-is-raw", {"current_domain": "www.github.com"}),
        ("ai-substring-hides-title-reason",
         {"current_domain": "MAIL.github.com", "current_title": "Python tutorial"}),
        ("ai-substring-distraction",
         {"current_domain": "AI.netflix.com", "current_title": "Funny cat videos"}),
        ("react-tie", {"current_title": "React reaction"}),
        ("cpp", {"current_title": "C++ templates explained"}),
        ("course-number", {"current_title": "CS 229 notes"}),
        ("ocw-number", {"current_title": "6.006 Fall 2011"}),
        ("title-cap-0.7", {"current_title": "MIT algorithm lecture research python exam math theorem docs"}),
        ("topic-stopwords-only", {"study_topic": "the of and", "current_title": "the of and"}),
        ("topic-full-match-on-distraction",
         {"study_topic": "Linear Algebra", "current_title": "linear algebra lecture 1",
          "current_domain": "netflix.com"}),
        ("topic-one-third", {"study_topic": "alpha beta gamma", "current_title": "beta x"}),
        ("topic-without-title", {"study_topic": "python", "current_domain": "github.com"}),
        ("session-distraction", {"current_domain": "tiktok.com", "session_active": True}),
        ("session-neutral-boost", {"current_domain": "example.com", "session_active": True}),
        ("session-mixed-study-title",
         {"current_domain": "youtube.com", "current_title": "Calculus lecture", "session_active": True}),
        ("trail-single", {"current_domain": "example.com", "recent_domains": ["github.com"]}),
        ("trail-window-of-five",
         {"current_domain": "example.com",
          "recent_domains": ["github.com"] * 3 + ["netflix.com"] * 5}),
        ("trail-adult-and-mixed-count-zero",
         {"current_domain": "example.com", "recent_domains": ["pornhub.com", "youtube.com"]}),
        ("clamp-high",
         {"current_domain": "github.com", "current_title": "Python algorithm lecture notes",
          "study_topic": "python", "session_active": True, "recent_domains": study_trail}),
        ("domain-and-url", {"current_domain": "github.com", "current_url": "https://netflix.com/"}),
        # Non-ASCII titles: Python's re is Unicode-aware, JS regexes are ASCII \b and \d.
        ("nonascii-cafe", {"current_title": "Café lecture notes"}),
        ("nonascii-nbsp", {"current_title": "machine learning"}),
        ("nonascii-o-umlaut-prefix", {"current_title": "Ölecture"}),
        ("nonascii-cjk-adjacent", {"current_title": "数学lecture"}),
        ("nonascii-arabic-digits", {"current_title": "CS ١٠١"}),
        ("nonascii-long-s", {"current_title": "ſtudy"}),
    ]
    for i, url in enumerate(URLS):
        cases.append((f"url-{i:02d}", {"current_url": url, "current_title": "lecture notes"}))

    for i in range(170):
        case: dict[str, Any] = {"current_title": rng.choice(TITLES)}
        where = rng.random()
        if where < 0.6:
            case["current_domain"] = rng.choice(DOMAINS)
        elif where < 0.9:
            case["current_url"] = rng.choice(URLS)
        topic = rng.choice(TOPICS)
        if topic is not None:
            case["study_topic"] = topic
        case["session_active"] = rng.random() < 0.4
        case["recent_domains"] = [rng.choice(DOMAINS) for _ in range(rng.randint(0, 7))]
        cases.append((f"grid-{i:03d}", case))
    return cases


def random_event(rng: random.Random, domains: list[str]) -> dict:
    event: dict[str, Any] = {
        "duration_seconds": rng.choice(DURATIONS),
        "timestamp": rng.choice(TIMESTAMPS),
        "is_distraction": rng.random() < 0.2,
    }
    where = rng.random()
    if where < 0.75:
        event["domain"] = rng.choice(domains)
    elif where < 0.95:
        event["url"] = rng.choice(URLS)
    return event


def pattern_cases(rng: random.Random) -> list[tuple[str, dict]]:
    def ev(domain: str, dur: int, ts: str | None = "2026-01-05T14:00:00", **extra: Any) -> dict:
        return {"domain": domain, "duration_seconds": dur, "timestamp": ts, **extra}

    cases: list[tuple[str, dict]] = [
        ("empty", {"events": []}),
        ("single-no-timestamp", {"events": [ev("netflix.com", 60, None)]}),
        ("timestamps", {"events": [ev("netflix.com", 60, ts) for ts in TIMESTAMPS]}),
        ("zero-durations", {"events": [ev("netflix.com", 0), ev("github.com", 0)]}),
        ("long-dwell-half-even-down", {"events": [ev("netflix.com", 120), ev("netflix.com", 121)]}),
        ("long-dwell-half-even-up", {"events": [ev("tiktok.com", 121), ev("tiktok.com", 122)]}),
        ("long-dwell-tie-order",
         {"events": [ev("tiktok.com", 200), ev("netflix.com", 200), ev("hulu.com", 300)]}),
        ("risk-tie-order",
         {"events": [ev("example.com", 10, is_distraction=True), ev("netflix.com", 10),
                     ev("github.com", 10), ev("arxiv.org", 10)]}),
        ("flagged-study-domain", {"events": [ev("github.com", 100, is_distraction=True)]}),
        ("url-and-empty-domain",
         {"events": [{"domain": "", "url": "https://www.netflix.com/x", "duration_seconds": 50,
                      "timestamp": "2026-01-05T09:00:00"}]}),
        ("chain-bigram-tie",
         {"events": [ev(d, 30) for d in ["netflix.com", "tiktok.com"] * 4 + ["hulu.com", "9gag.com"] * 4]}),
        ("chain-trigram",
         {"events": [ev(d, 30) for d in ["netflix.com", "tiktok.com", "instagram.com"] * 3]}),
        ("chain-self-loops", {"events": [ev("netflix.com", 30)] * 6}),
        ("unified-domains-only",
         {"events": [ev(d, 200) for d in ["youtube.com", "reddit.com", "x.com", "twitter.com",
                                         "disneyplus.com", "primevideo.com"] * 2]}),
        ("vulnerable-hours",
         {"events": [ev("netflix.com", 100, "2026-01-05T08:00:00"),
                     ev("netflix.com", 100, "2026-01-05T21:00:00"),
                     ev("github.com", 50, "2026-01-05T21:30:00"),
                     ev("github.com", 100, "2026-01-05T13:00:00")]}),
    ]
    for i in range(140):
        domains = CHAIN_DOMAINS if rng.random() < 0.4 else DOMAINS
        events = [random_event(rng, domains) for _ in range(rng.randint(1, 40))]
        cases.append((f"grid-{i:03d}", {"events": events}))
    return cases


THRESHOLD_TIMES = [0, 4, 10, 14, 15, 20, 21, 29, 30, 59, 60, 83, 84, 119, 120, 209, 210,
                   299, 300, 419, 420, 599, 600, 3600]
RISKS = [0.0, 0.25, 0.333, 0.5, 0.6, 0.75, 0.9, 1.0]


def random_context_result(rng: random.Random) -> dict:
    return {
        "classification": rng.choice(["study", "distraction", "distraction", "neutral"]),
        "confidence": rng.choice([0.0, 0.29, 0.3, 0.45, 0.8, 1.0]),
        "topic_relevance": rng.choice([0.0, 0.5]),
        "context_score": rng.choice([-1.0, -0.533, 0.0, 0.4]),
        "reasons": [],
        "is_adult": rng.random() < 0.05,
    }


def intervention_cases(rng: random.Random) -> list[tuple[str, dict]]:
    distraction = {"classification": "distraction", "confidence": 0.9, "context_score": -0.6}

    def case(**kw: Any) -> dict:
        return {"context_result": distraction, "pattern_result": {}, **kw}

    cases: list[tuple[str, dict]] = [
        ("adult", {"context_result": {**distraction, "is_adult": True}, "pattern_result": {}}),
        ("study", {"context_result": {"classification": "study", "confidence": 1.0},
                   "pattern_result": {}, "time_on_current_seconds": 9999}),
        ("low-confidence", case(context_result={**distraction, "confidence": 0.29},
                                time_on_current_seconds=9999)),
        ("unknown-domain-default-risk", case(time_on_current_seconds=22)),
        ("risk-from-pattern",
         case(current_domain="netflix.com", time_on_current_seconds=15,
              pattern_result={"domain_risk_scores": {"netflix.com": 1.0}})),
        ("prototype-key-domain", case(current_domain="constructor", time_on_current_seconds=22)),
        ("session-strict", case(session_active=True, time_on_current_seconds=15)),
        ("dismiss-streak-floor", case(recent_dismiss_streak=10, time_on_current_seconds=9)),
        ("compliant-relax", case(user_compliance_rate=1.0, time_on_current_seconds=29)),
        ("cooldown-floor", case(time_on_current_seconds=20)),
        ("format-minutes", case(time_on_current_seconds=180)),
        ("format-minutes-seconds", case(time_on_current_seconds=245, interventions_today=1)),
        ("hard-block", case(time_on_current_seconds=3600, interventions_today=5)),
    ]
    for i in range(140):
        current_domain = rng.choice([None, "netflix.com", "youtube.com", "example.com"])
        risks = {d: rng.choice(RISKS) for d in rng.sample(CHAIN_DOMAINS, rng.randint(0, 4))}
        if current_domain and rng.random() < 0.5:
            risks[current_domain] = rng.choice(RISKS)
        cases.append((f"grid-{i:03d}", {
            "context_result": random_context_result(rng),
            "pattern_result": {"domain_risk_scores": risks},
            "time_on_current_seconds": rng.choice(THRESHOLD_TIMES),
            "current_domain": current_domain,
            "session_active": rng.random() < 0.4,
            "total_distraction_seconds_today": rng.choice([0, 600, 5000]),
            "interventions_today": rng.randint(0, 7),
            "user_compliance_rate": rng.choice([0.0, 0.5, 0.7, 0.71, 0.75, 0.8, 0.95, 1.0]),
            "recent_dismiss_streak": rng.choice([0, 1, 2, 3, 4, 5, 6, 10]),
        }))
    return cases


def coordinator_cases(rng: random.Random) -> list[tuple[str, dict]]:
    history = [{"domain": "netflix.com", "duration_seconds": 600, "timestamp": "2026-01-05T14:00:00"},
               {"domain": "youtube.com", "duration_seconds": 600, "timestamp": "2026-01-05T14:10:00"}]
    cases: list[tuple[str, dict]] = [
        ("empty", {}),
        ("url-without-domain-uses-default-risk",
         {"current_url": "https://www.netflix.com/browse", "current_title": "Home",
          "time_on_current_seconds": 22, "historical_events": history}),
        ("domain-with-history-risk",
         {"current_domain": "netflix.com", "current_title": "Home",
          "time_on_current_seconds": 22, "historical_events": history}),
        ("youtube-distraction-title-with-history",
         {"current_domain": "youtube.com", "current_title": "Funny cat compilation",
          "time_on_current_seconds": 200, "historical_events": history}),
        ("none-title", {"current_title": None, "current_domain": "tiktok.com",
                        "time_on_current_seconds": 45}),
        ("adult", {"current_domain": "pornhub.com", "session_id": 7}),
    ]
    for i in range(120):
        case: dict[str, Any] = {"current_title": rng.choice(TITLES + [None])}
        where = rng.random()
        if where < 0.5:
            case["current_domain"] = rng.choice(DOMAINS)
        elif where < 0.8:
            case["current_url"] = rng.choice(URLS)
        else:
            case["current_domain"] = rng.choice(CHAIN_DOMAINS)
            case["current_url"] = f"https://{case['current_domain']}/"
        topic = rng.choice(TOPICS)
        if topic is not None:
            case["study_topic"] = topic
        case.update({
            "time_on_current_seconds": rng.choice(THRESHOLD_TIMES),
            "session_active": rng.random() < 0.4,
            "session_id": rng.choice([None, 1, 42]),
            "recent_domains": [rng.choice(DOMAINS) for _ in range(rng.randint(0, 6))],
            "historical_events": [random_event(rng, rng.choice([CHAIN_DOMAINS, DOMAINS]))
                                  for _ in range(rng.randint(0, 25))],
            "total_distraction_seconds_today": rng.choice([0, 1200]),
            "interventions_today": rng.randint(0, 4),
            "user_compliance_rate": rng.choice([0.0, 0.5, 0.75, 1.0]),
            "recent_dismiss_streak": rng.choice([0, 2, 3, 5]),
        })
        cases.append((f"grid-{i:03d}", case))
    return cases


# ── Output ───────────────────────────────────────────────────────────────────

def git_sha() -> str:
    return subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True, check=True
    ).stdout.strip()


def normalise(value: Any) -> Any:
    """-0.0 → 0.0 so both languages serialise the same number."""
    if isinstance(value, float) and value == 0.0:
        return 0.0
    if isinstance(value, dict):
        return {k: normalise(v) for k, v in value.items()}
    if isinstance(value, list):
        return [normalise(v) for v in value]
    return value


def run_suite(
    name: str,
    make_cases: Callable[[random.Random], list[tuple[str, dict]]],
    run: Callable[[dict], Any],
    seed: int,
    sha: str,
) -> int:
    cases = make_cases(random.Random(seed))
    ids = [case_id for case_id, _ in cases]
    assert len(ids) == len(set(ids)), f"duplicate case ids in {name}"

    lines = []
    for case_id, data in cases:
        with unified_priors():
            expected = run(data).model_dump(mode="json")
        expected_v2 = run(data).model_dump(mode="json")
        record = {"id": case_id, "input": data,
                  "expected": normalise(expected), "expected_v2": normalise(expected_v2)}
        lines.append(json.dumps(record, ensure_ascii=False))

    meta = {
        "suite": name,
        "generator": "backend/scripts/gen_golden_vectors.py",
        "git_sha": sha,
        "priors_version": PRIORS["version"],
        "python": f"{sys.version_info.major}.{sys.version_info.minor}",
        "seed": seed,
        "count": len(lines),
    }
    body = ",\n".join(lines)
    text = f'{{"meta": {json.dumps(meta)},\n"cases": [\n{body}\n]}}\n'
    (OUT_DIR / f"{name}.json").write_text(text, encoding="utf-8")
    return len(lines)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sha = git_sha()
    context, pattern = ContextAgent(), PatternAgent()
    intervention, coordinator = InterventionAgent(), CoordinatorAgent()
    suites = [
        ("context", context_cases, context.analyze),
        ("pattern", pattern_cases, pattern.analyze),
        ("intervention", intervention_cases, intervention.analyze),
        ("coordinator", coordinator_cases, coordinator.analyze),
    ]
    total = 0
    for offset, (name, make_cases, run) in enumerate(suites):
        count = run_suite(name, make_cases, run, SEED + offset, sha)
        print(f"{name}: {count} cases")
        total += count
    print(f"total: {total} cases → {OUT_DIR.relative_to(REPO)}")


if __name__ == "__main__":
    main()
