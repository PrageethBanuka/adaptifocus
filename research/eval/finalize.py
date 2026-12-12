#!/usr/bin/env python3
"""Merge two rater files (plus resolutions) into gold.csv with a fixed dev/test split.

Usage:
    python finalize.py labels_a.csv labels_b.csv [--resolutions resolutions.csv]

Every id in titles.csv must end up with a label: either both raters agree, or
resolutions.csv (columns id,label) settles it. Otherwise nothing is written.

Splits are assigned once, stratified by label, 50% dev / 50% test, with
random.Random(20261212). If gold.csv already exists, existing ids keep their
split; only new ids get one. Standard library only.
"""

import argparse
import csv
import random
import sys
from pathlib import Path

from agreement import DEFAULT_TITLES, HERE, LABELS, load_labels, load_titles

SEED = 20261212
DEFAULT_GOLD = HERE / "gold.csv"
SPLITS = ("dev", "test")


def load_existing_splits(path):
    """Return {id: split} from an existing gold.csv, or {} if there is none."""
    path = Path(path)
    if not path.exists():
        return {}
    with open(path, newline="", encoding="utf-8") as f:
        return {row["id"]: row["split"] for row in csv.DictReader(f) if row.get("split") in SPLITS}


def assign_splits(labels, existing=None, seed=SEED):
    """Return {id: split} for every id in `labels` ({id: label}).

    Ids already in `existing` keep their split. New ids are shuffled per label
    with a fixed seed and each goes to whichever split currently has fewer
    items of that label (dev on a tie), so every label stays close to 50/50.
    """
    existing = existing or {}
    rng = random.Random(seed)
    result = {rid: existing[rid] for rid in labels if rid in existing}
    for label in LABELS:
        ids = [rid for rid in labels if labels[rid] == label]
        n_dev = sum(1 for rid in ids if result.get(rid) == "dev")
        n_test = sum(1 for rid in ids if result.get(rid) == "test")
        new = sorted(rid for rid in ids if rid not in result)
        rng.shuffle(new)
        for rid in new:
            if n_dev <= n_test:
                result[rid], n_dev = "dev", n_dev + 1
            else:
                result[rid], n_test = "test", n_test + 1
    return result


def merge_labels(titles, a, b, resolutions):
    """Return (final {id: label}, unresolved [ids])."""
    final, unresolved = {}, []
    for rid in titles:
        la, lb = a.get(rid, ""), b.get(rid, "")
        if la and la == lb:
            final[rid] = la
        elif resolutions.get(rid):
            final[rid] = resolutions[rid]
        else:
            unresolved.append(rid)
    return final, unresolved


def write_gold(path, titles, labels, splits):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["id", "title", "domain", "source", "label", "split"])
        for rid in sorted(labels):
            t = titles[rid]
            w.writerow([rid, t["title"], t["domain"], t["source"], labels[rid], splits[rid]])


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("labels_a")
    p.add_argument("labels_b")
    p.add_argument("--resolutions", help="CSV with id,label for settled disagreements")
    p.add_argument("--titles", default=str(DEFAULT_TITLES))
    p.add_argument("--out", default=str(DEFAULT_GOLD))
    args = p.parse_args(argv)

    try:
        titles = load_titles(args.titles)
        a = load_labels(args.labels_a, titles)
        b = load_labels(args.labels_b, titles)
        res = load_labels(args.resolutions, titles) if args.resolutions else {}
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2

    labels, unresolved = merge_labels(titles, a, b, res)
    if unresolved:
        print(
            f"error: {len(unresolved)} ids have no agreed or resolved label; "
            f"add them to resolutions.csv. Not writing {args.out}.\n  "
            + ", ".join(unresolved[:20])
            + (" ..." if len(unresolved) > 20 else ""),
            file=sys.stderr,
        )
        return 1

    splits = assign_splits(labels, load_existing_splits(args.out))
    write_gold(args.out, titles, labels, splits)

    print(f"wrote {len(labels)} rows to {args.out}")
    for label in LABELS:
        dev = sum(1 for r in labels if labels[r] == label and splits[r] == "dev")
        test = sum(1 for r in labels if labels[r] == label and splits[r] == "test")
        print(f"  {label:<12} dev {dev:>4}  test {test:>4}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
