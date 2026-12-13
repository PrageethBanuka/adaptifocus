# Contributing to AdaptiFocus

Thanks for helping. AdaptiFocus is a privacy-first, local-first Chrome extension: browsing data
never leaves the device. Every change is judged against that promise first.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Report security or privacy
problems privately, as described in [SECURITY.md](SECURITY.md), never in a public issue.

## Repository layout

| Folder | What it is | Status |
| --- | --- | --- |
| `extension/` | AdaptiFocus 3.x: MV3, [WXT](https://wxt.dev), TypeScript (strict), Vitest | Active |
| `extension-legacy/` | 2.1 server-based extension, plain JS | Frozen: security fixes only |
| `backend/` | FastAPI API for legacy 2.1 (Python, ruff, pytest) | Maintenance |
| `dashboard/` | React + Vite analytics dashboard | Paused until Pro sync |
| `research/`, `paper/` | Study material and the LaTeX paper | — |

## Development setup

### Extension (3.x)

Needs Node 24 (`extension/.nvmrc`; `nvm use` picks it up).

```sh
cd extension
npm ci
npm run dev        # opens Chrome with the extension loaded
```

Before you push:

```sh
npm run lint && npm run typecheck && npm test && npm run build
```

If you change agent logic or the domain priors, regenerate the golden vectors (needs the backend
virtual environment, below) and commit them with the change:

```sh
PYTHON=../backend/venv/bin/python npm run golden
npm test
```

### Backend

Needs Python 3.12.

```sh
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements-dev.txt
uvicorn main:app --reload
```

Before you push:

```sh
ruff check . && pytest -q
```

### Dashboard

Needs Node 22 or later.

```sh
cd dashboard
npm ci
npm run dev        # before you push: npm run build
```

### Legacy extension

Load `extension-legacy/` unpacked from `chrome://extensions` (Developer mode). Only security fixes
are accepted. CI syntax-checks every script with `node --check`.

## Workflow

- **Trunk-based.** `main` is the only long-lived branch. Branch from it, keep the branch short
  (a few days at most), and open a pull request early. Name branches `feat/…`, `fix/…`, `docs/…` or
  `chore/…`.
- **Conventional commits.** `type(scope): summary`, for example
  `feat(extension): add focus overlay` or `fix(backend): scope events query to user`.
  Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `perf`, `test`, `build`, `ci`, `revert`.
  Scopes: `extension`, `legacy`, `backend`, `dashboard`, `docs`, `ci`, `deps`.
  Mark breaking changes with `!` (`feat(extension)!: …`) and a `BREAKING CHANGE:` footer.
- **Squash merge.** The pull request title becomes the commit on `main`, so give it the
  conventional-commit form.
- **One concern per pull request.** Smaller PRs get reviewed faster and are easier to revert.
- **Green before review.** CI, CodeQL, dependency review and the secret scan must pass. CodeRabbit
  reviews every PR automatically; resolve or answer its comments.
- **Changelog and versions.** Follow [docs/RELEASING.md](docs/RELEASING.md). Add user-visible
  changes to the component's `CHANGELOG.md` under "Unreleased".

Every PR is checked against [docs/QUALITY_CHECKLIST.md](docs/QUALITY_CHECKLIST.md). The pull
request template links to it.

## Privacy rules (extension)

These are hard rules. A PR that breaks one will not be merged until it is fixed or the rule is
changed in a separate, discussed PR.

1. **No network egress.** No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`,
   remote images, scripts or fonts, and no dependency that makes such calls.
2. **No telemetry.** No analytics, crash reporting or error-reporting SDKs.
3. **No remote code.** No `eval`, `new Function`, string timers or scripts loaded from a URL. Keep
   the default MV3 content security policy.
4. **Least privilege.** A new permission or host permission needs a written reason in the PR, the
   narrowest option that works, and an updated Chrome Web Store data-use disclosure.
5. **Collect less.** Store only what a feature needs (a domain rather than a full URL where that is
   enough). Never read page text, form input or keystrokes.
6. **Users stay in control.** New stored data is covered by export, delete-all and retention.
   Changing the stored shape needs a migration and a test for it.
7. **`src/core/` stays pure.** No browser APIs, no `Date`, no `fetch`. Pass time and data in.
   ESLint enforces part of this.
8. **Validate messages.** Parse every message between extension contexts with zod and check the
   sender.

## UI copy and accessibility

- Calm, specific, non-judgemental wording. Do not use: must, should, stop, failed, wasted, lost,
  streak, lazy.
- WCAG 2.2 AA: text contrast at least 4.5:1, everything usable by keyboard with a visible focus
  ring, and no motion when `prefers-reduced-motion` is set.

## Reporting bugs and ideas

Use the issue forms: **Bug report**, **Beta bug** (for the 3.x beta) or **Feature request**. Never
paste browsing history, URLs you visited or exported data into an issue.
