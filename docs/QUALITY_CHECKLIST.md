# Quality checklist

Every pull request and every release has to pass this list. Most of it is automated; the rest is
checked by the author and the reviewer. The [pull request template](../.github/pull_request_template.md)
links here, and CodeRabbit reads this file as a review guideline.

## How to read it

- **Auto: `Workflow / job`**: a GitHub Actions job (the required status check has the job's name).
- **Auto: CodeRabbit**: CodeRabbit flags it on the PR. It is an AI reviewer, so treat a pass as a
  hint, not proof; the human reviewer still checks.
- **Auto (post-merge)**: runs on `main` or on a schedule and reports to the Security tab.
- **Manual**: the author ticks it in the PR; the reviewer checks it.
- **Planned**: no gate exists yet. Check it by hand until the gate lands, then switch the label.
- **When**: PR (every pull request it applies to), Release (before tagging), or both.

## 1. Privacy

| # | Check | Gate | When |
| --- | --- | --- | --- |
| P1 | No new network egress from `extension/`: no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, remote images, scripts or fonts, and no dependency that makes such calls. | Auto: CodeRabbit pre-merge check "No new network egress" + Manual | PR |
| P2 | No telemetry, analytics or crash-reporting code or SDK. | Auto: CodeRabbit + Manual | PR |
| P3 | Permission, host permission, content-script match or `externally_connectable` changes in `extension/wxt.config.ts` are justified in the PR, use the narrowest option, and come with an updated store disclosure. | Auto: CODEOWNERS review + CodeRabbit; Manual | PR |
| P4 | Data minimisation: only fields the feature needs are stored (a domain rather than a full URL where that is enough); never page text, form input or keystrokes. | Manual | PR |
| P5 | Retention: any new stored data has a retention limit and is pruned. | Manual | PR |
| P6 | Export and delete-all still cover every stored field, including new ones; deleting leaves nothing behind in IndexedDB or `chrome.storage`. | Manual (Planned: unit test in `CI / extension`) | PR, Release |
| P7 | Zero-network end-to-end test passes: a scripted browsing session in a clean profile records zero requests from the extension. | Planned (e2e job) | PR, Release |
| P8 | Chrome Web Store privacy fields and the privacy policy match what the build actually does (data types, purpose, Limited Use statement). | Manual | Release |
| P9 | Legacy 2.1 / backend: nothing new is sent beyond what `extension-legacy/privacy_policy.html` discloses; `DELETE /auth/data` removes every table holding user data. | Auto: `CI / backend` (existing API tests) + Manual | PR |

## 2. Security

| # | Check | Gate | When |
| --- | --- | --- | --- |
| S1 | No new dependency with a known high or critical vulnerability, or a licence outside the allow list. | Auto: `Dependency review / dependency-review` | PR |
| S2 | No secrets in commits. | Auto: GitHub push protection (setting), `Secret scan / trufflehog`, CodeRabbit gitleaks | PR |
| S3 | Static analysis is clean for new code. | Auto: `CodeQL / Analyze (javascript-typescript)`, `Analyze (python)`, `Analyze (actions)` | PR |
| S4 | Third-party actions pinned to a full commit SHA with a version comment; workflow `permissions:` read-only at the top, writes only per job; no `pull_request_target`; no untrusted `${{ }}` in `run:`. | Auto: CodeRabbit (actionlint, zizmor); Auto (post-merge): Scorecard Pinned-Dependencies, Token-Permissions, Dangerous-Workflow | PR |
| S5 | The built manifest keeps the default MV3 content security policy (no `unsafe-eval`, no remote script sources). Check `extension/.output/chrome-mv3/manifest.json`. | Manual | PR (when `wxt.config.ts` changes), Release |
| S6 | No remote or dynamic code: no `eval`, `new Function`, string timers, `importScripts` of a URL, or CDN scripts. | Auto: CodeRabbit + CodeQL; Manual | PR |
| S7 | Every message between extension contexts, and every value read back from storage or an import file, is parsed with zod and the sender is checked. | Manual | PR |
| S8 | No `innerHTML`/`document.write` with dynamic content. | Auto: CodeQL (XSS queries) + Manual | PR |
| S9 | Backend routes that touch user data require the signed-in user and scope queries to that user; admin routes keep requiring `X-Admin-Key`. | Auto: CodeRabbit path instructions + `CI / backend`; Manual | PR |
| S10 | Open Dependabot and code-scanning alerts reviewed; nothing high or critical left open. | Manual | Release |

## 3. Correctness and tests

| # | Check | Gate | When |
| --- | --- | --- | --- |
| C1 | Unit tests added or updated for the change, and passing. | Auto: `CI / extension` (`npm test`), `CI / backend` (`pytest`) | PR |
| C2 | Golden parity with the Python agents holds; goldens regenerated and committed when agent logic or priors change (priors `version` bumped). | Auto: `CI / extension` (`golden.test.ts`, `priors-diff.test.ts`); Manual regeneration | PR |
| C3 | Type check passes (TypeScript strict). | Auto: `CI / extension` (`npm run typecheck`) | PR |
| C4 | Lint passes, including the `src/core/` purity rule. | Auto: `CI / extension` (ESLint), `CI / backend` (ruff) | PR |
| C5 | Everything builds. | Auto: `CI / extension`, `CI / dashboard`, `CI / extension-legacy` | PR |
| C6 | Storage shape changes ship with a migration and a test that opens a database written by the previous version. | Manual (runs in `CI / extension` once written) | PR |
| C7 | Accuracy eval gate: macro-F1 on the labelled eval set does not drop, and the wrong-nudge rate does not rise, beyond the thresholds recorded with the eval set. | Planned | PR (classifier changes), Release |
| C8 | Policy simulation: replaying recorded sessions through the nudge policy gives no unexpected change in how often and when nudges fire. | Planned | PR (policy changes), Release |

## 4. Accessibility and UX

| # | Check | Gate | When |
| --- | --- | --- | --- |
| A1 | Text contrast at least 4.5:1 (3:1 for large text and for UI component boundaries) in light and dark themes. | Manual | PR (UI) |
| A2 | Every control works by keyboard alone, in a logical order, with a visible focus ring; overlays trap and return focus and close with Escape. | Manual | PR (UI) |
| A3 | Under `prefers-reduced-motion: reduce`, no animation beyond simple fades. | Manual | PR (UI) |
| A4 | Calm copy: no user-visible string uses must, should, stop, failed, wasted, lost, streak or lazy. | Auto: CodeRabbit pre-merge check "Calm UI copy" (warning); Planned: copy-lint script in CI | PR (UI) |
| A5 | Screen-reader names on icon-only buttons; status changes announced politely (`aria-live="polite"`). | Manual | PR (UI) |

## 5. Performance budgets

Proposed budgets; confirm them against a measured baseline, then record the numbers here.

| # | Check | Gate | When |
| --- | --- | --- | --- |
| B1 | Service worker cold start to first handled tab event: at most 100 ms on a mid-range laptop. | Manual (DevTools on the service worker) | Release |
| B2 | Extension memory at idle after an hour of browsing: at most 30 MB in Chrome's Task Manager. | Manual | Release |
| B3 | Popup or overlay first paint: at most 100 ms. | Manual | Release (UI) |
| B4 | Built zip size does not grow by more than 10% without a reason in the PR. | Manual | PR (dependencies), Release |

## 6. Release

| # | Check | Gate | When |
| --- | --- | --- | --- |
| R1 | Version bumped only in its single source and mapped for Chrome as in [RELEASING.md](RELEASING.md). | Manual (Planned: tag-matches-version check in the release workflow) | Release |
| R2 | Component `CHANGELOG.md`: "Unreleased" moved into the new version section. | Manual | Release |
| R3 | The zip uploaded to the store is the one CI built from the tag, unchanged. | Planned (release workflow); Manual until then | Release |
| R4 | SBOM (CycloneDX, `npm sbom --sbom-format cyclonedx`) attached to the GitHub Release. | Planned | Release |
| R5 | Build provenance attestation for the zip (GitHub artifact attestations). | Planned | Release |
| R6 | Smoke test in a clean Chrome profile: install, run a focus session, see a nudge, export, delete everything, uninstall. | Manual | Release |
| R7 | Beta builds go to the BETA listing only; never promoted in place to the public listing. | Manual | Release |

## 7. Repository hygiene

| # | Check | Gate | When |
| --- | --- | --- | --- |
| H1 | PR title is a conventional commit (it becomes the squash commit). | Auto: CodeRabbit title check (warning) | PR |
| H2 | Code owner reviewed. | Auto: CODEOWNERS + branch ruleset | PR |
| H3 | No committed secrets, `.env` files, build output, binaries or personal data (including real browsing data in tests). | Auto: secret scan, `.gitignore`; Auto (post-merge): Scorecard Binary-Artifacts; Manual | PR |
| H4 | Docs updated with behaviour: README, `extension/README.md`, this checklist, store listing text. | Manual | PR |
| H5 | Dependabot PRs handled weekly; Scorecard results reviewed monthly. | Manual | Ongoing |
| H6 | A top-level `LICENSE` file matches the licence the README states. | Manual (Auto (post-merge): Scorecard License) | Release |

## Sources

- OpenSSF Scorecard checks: <https://github.com/ossf/scorecard/blob/main/docs/checks.md>
- OpenSSF Scorecard Action: <https://github.com/ossf/scorecard-action>
- Chrome Web Store program policies (Limited Use, Use of Permissions, MV3 remotely hosted code, Code Readability): <https://developer.chrome.com/docs/webstore/program-policies/policies>
- Chrome Web Store privacy fields: <https://developer.chrome.com/docs/webstore/cws-dashboard-privacy>
- Chrome extensions, Stay secure: <https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure>
- OWASP Browser Extension Vulnerabilities Cheat Sheet: <https://cheatsheetseries.owasp.org/cheatsheets/Browser_Extension_Vulnerabilities_Cheat_Sheet.html>
- GitHub code scanning with CodeQL: <https://docs.github.com/en/code-security/code-scanning>
- GitHub dependency review action: <https://github.com/actions/dependency-review-action>
- GitHub secret scanning and push protection: <https://docs.github.com/en/code-security/secret-scanning>
- GitHub Actions security hardening: <https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions>
- GitHub artifact attestations: <https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations>
- WCAG 2.2: <https://www.w3.org/TR/WCAG22/>
