# Labelled evaluation set (B10)

A small, hand-labelled set of browser tab titles used to measure how well the
AdaptiFocus classifier works before anyone else installs the extension.

We report:

- **macro-F1** over the three labels (study, distraction, neutral).
- **wrong-nudge rate**: the share of gold `study` pages that the classifier
  labels `distraction`. This is the error users feel most, because it means
  nudging someone who is on task. Keep it as low as possible.

The titles are synthetic but realistic. They were written for this set in the
style of real sites. None of them come from anyone's browsing history, and they
contain no personal data.

## Files

| File | What it is |
| --- | --- |
| `titles.csv` | `id,title,domain,source,draft_label`. About 400 titles. `domain` is the hostname without `www.`, which is what the extension sees. `draft_label` is a machine-written guess: do not look at it while labelling. |
| `label_template.csv` | `id,label,notes`, with every label blank. Copy it for each rater. |
| `labels_<name>.csv` | One per rater. Commit these. |
| `disagreements.csv` | Written by `agreement.py`. |
| `resolutions.csv` | `id,label`: how each disagreement was settled. |
| `gold.csv` | Final labels and the dev/test split, written by `finalize.py`. |

## Labels

Imagine the person is in a focus session, studying or working. Ask: **would a
reasonable person in a study or work session consider this page on task?**

- **study**: on task for studying or professional work. Lectures, course
  sites, docs, papers, Stack Overflow, your own notes and documents, and work
  tools such as Jira, Figma or a team Slack channel about work. A search or
  Wikipedia page counts when its topic is clearly academic or work-related.
- **distraction**: a reasonable person would call this off task. Entertainment,
  social feeds, memes, shopping, streaming, games, sport, gossip and general
  news. This includes pages that are "interesting" or "about productivity" but
  are not the work itself, for example a pop-science video or a
  "10 productivity hacks" article.
- **neutral**: utility pages that are neither on nor off task. An email inbox,
  banking, settings, sign-in pages, a new tab, a calendar, and search pages
  with no clear topic.

When you are unsure, decide from the title and domain alone, as the classifier
must, and write a short reason in `notes`. Don't guess what the user might
privately be studying. A Wikipedia page about a pop star is a distraction even
though a music student might need it.

## How to label

1. Copy the template: `cp label_template.csv labels_<yourname>.csv`.
2. Fill in `label` (study, distraction or neutral) for every row. Use only
   `titles.csv` for the title and domain, and **do not look at `draft_label`**
   or at anyone else's file until you have finished. Hide the `draft_label`
   column in your spreadsheet if that helps.
3. Leave a label blank only if you really cannot decide. Blank rows are skipped
   when agreement is computed, and the scripts report how many were skipped.

At least two people label the set independently.

## Agreement

```
python3 agreement.py labels_a.csv labels_b.csv --out disagreements.csv
```

This prints counts per rater, observed agreement, Cohen's kappa and a 3x3
confusion table, and writes every disagreement to `disagreements.csv`.

Aim for **kappa ≥ 0.7**. If you get less, the guidelines are unclear. Talk
through the disagreements, tighten the definitions above, and relabel before
you settle anything.

## Settling disagreements

Meet, go through `disagreements.csv` together, and agree on one label for each
row, using the definitions above. Write the result to `resolutions.csv` with
columns `id,label`. Also add any rows that either rater left blank. If a rule
changed during the discussion, update this README so the next round uses it.

## Finalising

```
python3 finalize.py labels_a.csv labels_b.csv --resolutions resolutions.csv
```

This writes `gold.csv`. It refuses to write anything while any row has neither
an agreed label nor a resolution.

The split is assigned once, stratified by label: 50% `dev` and 50% `test`,
using the fixed seed `random.Random(20261212)`. Re-running keeps every existing
id's split, and only new ids get one, so the split never reshuffles.

**`test` is held out.** Use `dev` for building and tuning, which covers rules,
thresholds, prompts and error analysis. Use `test` only to report final
numbers, and never tune on it or read through its errors.

## Tests

```
python3 -m unittest discover research/eval
```

The scripts use only the Python 3 standard library.
