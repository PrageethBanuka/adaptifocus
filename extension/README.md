# AdaptiFocus (next)

The local-first rewrite of the AdaptiFocus extension (Phase 1), built with
[WXT](https://wxt.dev) next to the legacy `extension/`, which keeps shipping
untouched until the cutover.

It runs the ported agents in **shadow mode**: the background worker tracks the
focused tab and, when a visit ends, classifies it and stores a visit record
(including the intervention v2 would have shown) in IndexedDB. Nothing is shown
on pages yet and nothing leaves the device: no network calls.

**Sessions** (B2) are running. Click the toolbar icon for the popup (start a
session, see the timer, park a thought, take a break, end with an outcome and a
note for next time), or start one from the address bar with
`f [25|50|open] <smallest next step>` (`f park <thought>` parks a thought).
Blocks, breaks, the wrap-up and stand-up prompts come as system notifications,
and the toolbar icon is the timer: a ring that fills each minute (ember on
breaks, dashed while another app is in front) with the minutes left on the badge. Time with another app in front or
away from the computer is tracked separately. Onboarding opens on install.

Permissions: `tabs`, `storage`, `alarms`, `idle`, `notifications`; page access
(`<all_urls>`) is optional and requested in onboarding, only for the page fade (B4).

```
src/core/          pure TS (no browser APIs, no Date; ESLint enforces it):
                   ported agents, session state machine, omnibox parser, wellbeing
src/storage/       IndexedDB (visits, sessions) and storage.local (settings, active session)
src/background/    session controller and address-bar handler
src/entrypoints/   background worker, popup, onboarding page
src/ui/base.css    design tokens (look B, light and dark)
src/copy.ts        every sentence shown outside HTML; tests/copy.test.ts bans blame words
tests/golden/      golden vectors generated from the Python agents
```

## Scripts

| Script              | What it does                                         |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | WXT dev mode (opens Chrome with the extension)       |
| `npm run build`     | Production build to `.output/chrome-mv3`             |
| `npm run zip`       | Store-ready zip                                      |
| `npm run typecheck` | `tsc --noEmit`                                       |
| `npm run lint`      | ESLint, including the `src/core/` purity rule        |
| `npm test`          | Vitest: golden parity, priors diff, units            |
| `npm run golden`    | Regenerate `tests/golden/*.json` from the Python agents |
| `node scripts/gen-icons.mjs` | Redraw `public/icon/*.png`                  |

## Golden vectors

The Python agents are the reference until the cutover.
`backend/scripts/gen_golden_vectors.py` runs them on about 670 deterministic
cases and writes two outputs per case:

- `expected`: agents with `src/core/priors/domain-priors.json` monkeypatched in.
  The TS port must match this exactly.
- `expected_v2`: agents as they are. `priors-diff.test.ts` checks that every
  case where the two differ involves a domain we deliberately unified
  (youtube, reddit, twitter, x are "mixed" everywhere; disneyplus and
  primevideo are "distraction").

When you change agent logic (in Python and TS) or the priors (bump `version`):

```sh
PYTHON=../backend/venv/bin/python npm run golden   # needs the backend deps
npm test
```

The generator disables Gemini, and its output has no timestamps (only the git
sha and priors version in `meta`), so regenerating unchanged code gives
identical files. CI does not regenerate goldens.

Parity traps handled in `src/core/py.ts`: `round()` (half-even on the exact
binary value), `sum()` (Neumaier compensation since CPython 3.12), the hour from
`datetime.fromisoformat` (read from the string, never `new Date()`),
`urlparse().hostname`, `str.split()` whitespace, stable tie order
(`sorted`/`Counter.most_common`), and `-0` (normalised to `0`).

## Known parity diffs

Listed in `tests/golden/load.ts` (`KNOWN_DIFFS`). The test fails if a listed case
stops differing.

- **Non-ASCII titles.** JS `\b`, `\w` and `\d` are ASCII-only, and
  case-insensitive matching without the `u` flag does not fold characters such
  as `ſ` to `s`. Python's `re` is Unicode-aware. So `Ölecture` and `数学lecture`
  match "lecture" in TS but not in Python, and `ſtudy` matches "study" only in
  Python. We do not emulate this.
- **Regex `\s`.** Python also treats `\x1c`–`\x1f` and `\x85` as whitespace; JS
  treats `﻿` as whitespace. There are no golden cases for this.
- **Timestamps.** `hourFromIso` reads the extended ISO form, which is what the
  extension writes. Python also accepts basic (`20260105T1030`) and week-date
  forms. TS returns `null` for those.
- **URLs.** `pyHostname` checks bracketed IPv6 hosts only approximately and
  skips Python's NFKC netloc check.

## Toolchain notes

- Node 24 (see `.nvmrc`); CI reads the same file.
- `@emnapi/core` and `@emnapi/runtime` are pinned dev dependencies only so that `npm ci`
  works on Linux: Vite 8's bundler has a WebAssembly fallback package that requires this
  pre-release, and npm leaves it out of lockfiles otherwise. They are never bundled into
  the extension. Remove them once Rolldown depends on a stable `@emnapi`.
