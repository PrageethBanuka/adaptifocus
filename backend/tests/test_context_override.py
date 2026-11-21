"""Context-aware classification: the page title can override what the domain suggests."""

import pytest

from agents.context_agent import ContextAgent

agent = ContextAgent()


@pytest.mark.parametrize(
    ("domain", "title", "topic", "expected"),
    [
        ("youtube.com", "Funny Cat Compilation 2024", None, "distraction"),
        ("youtube.com", "MIT 6.006 Data Structures Algorithm Lecture 1", None, "study"),
        ("youtube.com", "Python Machine Learning Tutorial", "machine learning", "study"),
        ("youtube.com", "YouTube", None, "neutral"),
        ("youtube.com", "Chinese Remainder Theorem Introduction", None, "study"),
        ("youtube.com", "Discrete Mathematics: Chinese Remainder Theorem", None, "study"),
        ("youtube.com", "Number Theory - Chinese Remainder Theorem", None, "study"),
        ("scholar.google.com", "Research papers", None, "study"),
        ("instagram.com", "Instagram", None, "distraction"),
        ("reddit.com", "Understanding Python programming async await tutorial", None, "study"),
    ],
)
def test_title_aware_classification(domain, title, topic, expected):
    result = agent.analyze({"current_domain": domain, "current_title": title, "study_topic": topic})
    assert result.classification == expected


def test_distracting_title_not_rescued_by_study_trajectory():
    result = agent.analyze({
        "current_domain": "youtube.com",
        "current_title": "Funny Cat Videos",
        "recent_domains": ["github.com", "stackoverflow.com"],
    })
    assert result.classification == "distraction"


def test_unknown_page_follows_study_trajectory():
    result = agent.analyze({
        "current_domain": "example.org",
        "current_title": "Welcome",
        "recent_domains": ["github.com", "stackoverflow.com"],
    })
    assert result.classification == "study"
