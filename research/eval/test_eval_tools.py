"""Tests for agreement.py and finalize.py. Run: python3 -m unittest discover research/eval"""

import contextlib
import csv
import io
import os
import tempfile
import unittest

import agreement
import finalize


def write_csv(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def quiet(fn, *args):
    """Call fn(*args) with stdout/stderr captured; return its result."""
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return fn(*args)


class KappaTest(unittest.TestCase):
    def test_textbook_example(self):
        # Classic 2x2 example: 50 items, both "yes" 20, A yes/B no 5,
        # A no/B yes 10, both "no" 15. p_o = 0.70, p_e = 0.50, kappa = 0.40.
        pairs = (
            [("x", "study", "study")] * 20
            + [("x", "study", "distraction")] * 5
            + [("x", "distraction", "study")] * 10
            + [("x", "distraction", "distraction")] * 15
        )
        self.assertAlmostEqual(agreement.observed_agreement(pairs), 0.70)
        self.assertAlmostEqual(agreement.cohen_kappa(pairs), 0.40)

    def test_three_class_example(self):
        # Diagonal 10/10/10, plus 5 study->distraction and 5 neutral->study.
        # n=40, p_o=0.75; A marginals 15/10/15, B marginals 15/15/10
        # p_e = (15*15 + 10*15 + 15*10) / 1600 = 0.328125
        pairs = (
            [("x", "study", "study")] * 10
            + [("x", "distraction", "distraction")] * 10
            + [("x", "neutral", "neutral")] * 10
            + [("x", "study", "distraction")] * 5
            + [("x", "neutral", "study")] * 5
        )
        expected = (0.75 - 0.328125) / (1 - 0.328125)
        self.assertAlmostEqual(agreement.cohen_kappa(pairs), expected)

    def test_perfect_agreement(self):
        pairs = [("a", "study", "study"), ("b", "neutral", "neutral"), ("c", "distraction", "distraction")]
        self.assertAlmostEqual(agreement.cohen_kappa(pairs), 1.0)

    def test_confusion_counts(self):
        pairs = [("a", "study", "distraction"), ("b", "study", "distraction"), ("c", "neutral", "neutral")]
        table = agreement.confusion(pairs)
        self.assertEqual(table[("study", "distraction")], 2)
        self.assertEqual(table[("neutral", "neutral")], 1)
        self.assertEqual(sum(table.values()), 3)


class FilesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name
        self.titles = self.path("titles.csv")
        write_csv(
            self.titles,
            ["id", "title", "domain", "source", "draft_label"],
            [
                ["t001", "Lecture 1 - YouTube", "youtube.com", "youtube", "study"],
                ["t002", "Home - Netflix", "netflix.com", "streaming", "distraction"],
                ["t003", "Inbox - Gmail", "mail.google.com", "email", "neutral"],
                ["t004", "r/memes", "reddit.com", "reddit", "distraction"],
            ],
        )

    def tearDown(self):
        self.tmp.cleanup()

    def path(self, name):
        return os.path.join(self.dir, name)

    def labels(self, name, rows):
        p = self.path(name)
        write_csv(p, ["id", "label", "notes"], rows)
        return p

    def test_skip_empty(self):
        titles = agreement.load_titles(self.titles)
        a = agreement.load_labels(
            self.labels("a.csv", [["t001", "study", ""], ["t002", "", ""], ["t003", "neutral", ""], ["t004", "distraction", ""]]),
            titles,
        )
        b = agreement.load_labels(
            self.labels("b.csv", [["t001", "Study", ""], ["t002", "distraction", ""], ["t003", "", ""], ["t004", "neutral", ""]]),
            titles,
        )
        pairs, skipped = agreement.pair_up(a, b)
        self.assertEqual(skipped, 2)
        self.assertEqual([p[0] for p in pairs], ["t001", "t004"])
        self.assertEqual(pairs[0], ("t001", "study", "study"))  # case-insensitive

    def test_unknown_label_exits_nonzero(self):
        a = self.labels("a.csv", [["t001", "work", ""]])
        b = self.labels("b.csv", [["t001", "study", ""]])
        rc = quiet(agreement.main, [a, b, "--titles", self.titles, "--out", self.path("d.csv")])
        self.assertNotEqual(rc, 0)

    def test_unknown_id_exits_nonzero(self):
        a = self.labels("a.csv", [["t999", "study", ""]])
        b = self.labels("b.csv", [["t001", "study", ""]])
        rc = quiet(agreement.main, [a, b, "--titles", self.titles, "--out", self.path("d.csv")])
        self.assertNotEqual(rc, 0)

    def test_disagreements_written(self):
        a = self.labels("a.csv", [["t001", "study", ""], ["t004", "distraction", ""]])
        b = self.labels("b.csv", [["t001", "study", ""], ["t004", "neutral", ""]])
        out = self.path("d.csv")
        rc = quiet(agreement.main, [a, b, "--titles", self.titles, "--out", out])
        self.assertEqual(rc, 0)
        with open(out, newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(rows, [{"id": "t004", "title": "r/memes", "domain": "reddit.com", "a": "distraction", "b": "neutral"}])

    def test_finalize_refuses_unresolved_then_writes(self):
        a = self.labels("a.csv", [["t001", "study", ""], ["t002", "distraction", ""], ["t003", "neutral", ""], ["t004", "distraction", ""]])
        b = self.labels("b.csv", [["t001", "study", ""], ["t002", "distraction", ""], ["t003", "neutral", ""], ["t004", "neutral", ""]])
        gold = self.path("gold.csv")
        args = [a, b, "--titles", self.titles, "--out", gold]
        self.assertEqual(quiet(finalize.main, args), 1)
        self.assertFalse(os.path.exists(gold))

        res = self.path("resolutions.csv")
        write_csv(res, ["id", "label"], [["t004", "distraction"]])
        self.assertEqual(quiet(finalize.main, args + ["--resolutions", res]), 0)
        with open(gold, newline="", encoding="utf-8") as f:
            rows = {r["id"]: r for r in csv.DictReader(f)}
        self.assertEqual(rows["t004"]["label"], "distraction")
        self.assertEqual(set(rows), {"t001", "t002", "t003", "t004"})
        self.assertTrue(all(r["split"] in ("dev", "test") for r in rows.values()))


class SplitTest(unittest.TestCase):
    def make_labels(self, n):
        cycle = ["study", "study", "distraction", "distraction", "neutral"]
        return {f"t{i:03d}": cycle[i % 5] for i in range(1, n + 1)}

    def test_stable_across_runs(self):
        labels = self.make_labels(100)
        self.assertEqual(finalize.assign_splits(labels), finalize.assign_splits(labels))

    def test_stratified_half_and_half(self):
        labels = self.make_labels(100)
        splits = finalize.assign_splits(labels)
        for label in agreement.LABELS:
            ids = [r for r in labels if labels[r] == label]
            dev = sum(1 for r in ids if splits[r] == "dev")
            self.assertLessEqual(abs(dev - (len(ids) - dev)), 1, label)

    def test_existing_splits_kept_when_ids_added(self):
        first = finalize.assign_splits(self.make_labels(80))
        grown = self.make_labels(100)
        second = finalize.assign_splits(grown, existing=first)
        for rid, split in first.items():
            self.assertEqual(second[rid], split)
        self.assertEqual(set(second), set(grown))
        # still roughly balanced per label after adding ids
        for label in agreement.LABELS:
            ids = [r for r in grown if grown[r] == label]
            dev = sum(1 for r in ids if second[r] == "dev")
            self.assertLessEqual(abs(dev - (len(ids) - dev)), 1, label)

    def test_existing_split_kept_even_if_label_changes(self):
        labels = self.make_labels(20)
        first = finalize.assign_splits(labels)
        labels["t001"] = "neutral" if labels["t001"] != "neutral" else "study"
        self.assertEqual(finalize.assign_splits(labels, existing=first)["t001"], first["t001"])


if __name__ == "__main__":
    unittest.main()
