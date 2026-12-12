#!/usr/bin/env python3
"""Inter-rater agreement for the AdaptiFocus evaluation set.

Usage:
    python agreement.py labels_a.csv labels_b.csv [--out disagreements.csv]

Reports n, per-class counts for each rater, observed agreement, Cohen's kappa
and a 3x3 confusion table, and writes the disagreement rows for settling.
Rows where either rater left the label empty are skipped and counted.
Standard library only.
"""

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

LABELS = ("study", "distraction", "neutral")
HERE = Path(__file__).resolve().parent
DEFAULT_TITLES = HERE / "titles.csv"


def load_titles(path):
    """Return {id: row} from titles.csv."""
    with open(path, newline="", encoding="utf-8") as f:
        return {row["id"]: row for row in csv.DictReader(f)}


def load_labels(path, known_ids, column="label"):
    """Return {id: label} from a rater file. Empty labels are kept as ''.

    Raises ValueError on an unknown label or an id not in titles.csv.
    """
    out = {}
    with open(path, newline="", encoding="utf-8") as f:
        for line_no, row in enumerate(csv.DictReader(f), start=2):
            rid = (row.get("id") or "").strip()
            label = (row.get(column) or "").strip().lower()
            if rid not in known_ids:
                raise ValueError(f"{path}:{line_no}: id {rid!r} is not in titles.csv")
            if label and label not in LABELS:
                raise ValueError(
                    f"{path}:{line_no}: unknown label {label!r} for {rid} "
                    f"(expected one of {', '.join(LABELS)})"
                )
            out[rid] = label
    return out


def pair_up(a, b):
    """Return (pairs, skipped): pairs is [(id, label_a, label_b)] for ids both
    raters labelled; skipped counts ids where either label is empty or missing."""
    pairs, skipped = [], 0
    for rid in sorted(set(a) | set(b)):
        la, lb = a.get(rid, ""), b.get(rid, "")
        if la and lb:
            pairs.append((rid, la, lb))
        else:
            skipped += 1
    return pairs, skipped


def observed_agreement(pairs):
    if not pairs:
        return 0.0
    return sum(1 for _, la, lb in pairs if la == lb) / len(pairs)


def cohen_kappa(pairs):
    """Cohen's kappa = (p_o - p_e) / (1 - p_e)."""
    n = len(pairs)
    if n == 0:
        return 0.0
    p_o = observed_agreement(pairs)
    count_a = Counter(la for _, la, _ in pairs)
    count_b = Counter(lb for _, _, lb in pairs)
    p_e = sum(count_a[k] * count_b[k] for k in set(count_a) | set(count_b)) / (n * n)
    if p_e == 1.0:  # both raters used one identical label for everything
        return 1.0
    return (p_o - p_e) / (1 - p_e)


def confusion(pairs):
    """Return {(label_a, label_b): count} over all LABELS x LABELS."""
    table = {(x, y): 0 for x in LABELS for y in LABELS}
    for _, la, lb in pairs:
        table[(la, lb)] += 1
    return table


def format_confusion(table):
    width = max(len(x) for x in LABELS) + 2
    lines = ["A \\ B".ljust(width) + "".join(y.rjust(width) for y in LABELS)]
    for x in LABELS:
        lines.append(x.ljust(width) + "".join(str(table[(x, y)]).rjust(width) for y in LABELS))
    return "\n".join(lines)


def write_disagreements(path, pairs, titles):
    rows = [(rid, la, lb) for rid, la, lb in pairs if la != lb]
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["id", "title", "domain", "a", "b"])
        for rid, la, lb in rows:
            w.writerow([rid, titles[rid]["title"], titles[rid]["domain"], la, lb])
    return len(rows)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("labels_a")
    p.add_argument("labels_b")
    p.add_argument("--out", default="disagreements.csv", help="where to write disagreements")
    p.add_argument("--titles", default=str(DEFAULT_TITLES))
    args = p.parse_args(argv)

    try:
        titles = load_titles(args.titles)
        a = load_labels(args.labels_a, titles)
        b = load_labels(args.labels_b, titles)
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2

    pairs, skipped = pair_up(a, b)
    count_a = Counter(la for _, la, _ in pairs)
    count_b = Counter(lb for _, _, lb in pairs)

    print(f"n (both labelled): {len(pairs)}")
    print(f"skipped (empty in either file): {skipped}")
    print(f"{'class':<12}{'A':>6}{'B':>6}")
    for k in LABELS:
        print(f"{k:<12}{count_a[k]:>6}{count_b[k]:>6}")
    print(f"observed agreement: {observed_agreement(pairs):.3f}")
    print(f"Cohen's kappa: {cohen_kappa(pairs):.3f}")
    print("confusion (rows = A, columns = B):")
    print(format_confusion(confusion(pairs)))
    n_dis = write_disagreements(args.out, pairs, titles)
    print(f"wrote {n_dis} disagreements to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
