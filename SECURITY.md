# Security policy

AdaptiFocus promises that browsing data stays on the user's device. We treat anything that breaks
that promise (data leaving the device, a hidden network call, a permission the extension does not
need) as a security vulnerability, not just a bug.

## Supported versions

| Component | Version | Security fixes |
| --- | --- | --- |
| Extension 3.x (local-first) | latest `3.x` beta and, once released, latest `3.x` | Yes |
| Legacy extension 2.1 | `2.1.x` | Security fixes only, until 3.0 replaces it on the store |
| Backend API (serves legacy 2.1) | `2.1.x` | Security fixes only, for as long as legacy 2.1 is live |
| Dashboard | `main` | Best effort |
| Anything older than the versions above | — | No |

Version numbers follow [docs/RELEASING.md](docs/RELEASING.md). Fixes ship as a new patch or beta
release; we do not patch old betas.

## Reporting a vulnerability

Please report privately. Do not open a public issue, pull request or discussion.

1. Go to the repository's **Security and quality** tab and click **Report a vulnerability**
   ([direct link](https://github.com/PrageethBanuka/adaptifocus/security/advisories/new)).
2. Describe the issue, the affected component and version, steps to reproduce, and the impact.
   A proof of concept helps.
3. Submit. Only the maintainers can see the report. We may invite you to a private fork to work on
   the fix together.

If that button is missing, open an issue titled "Security: private contact requested" with no
details, and a maintainer will reply with a private channel.

## What to expect

| Step | Target |
| --- | --- |
| Acknowledge your report | within 3 working days |
| Confirm or rule out the issue, with a severity (CVSS) | within 10 working days |
| Fix released: critical or high | within 30 days of confirmation |
| Fix released: medium or low | within 90 days of confirmation |
| Public advisory (with credit, if you want it) | when the fix is available, at most 90 days after the report unless we agree otherwise |

AdaptiFocus is maintained by a small team, so these are targets, not guarantees. We will keep you
updated in the advisory thread, and tell you early if a target will slip.

## Scope

In scope:

- `extension/` (3.x) and `extension-legacy/` (2.1): data leaving the device, permission misuse,
  remote code execution, XSS in extension pages, message-passing flaws, storage that outlives a
  delete.
- `backend/`: authentication and authorisation bypass, access to another user's data, incomplete
  data deletion, injection.
- `.github/workflows/`: anything that lets an untrusted pull request run code with write access or
  read secrets.

Out of scope: denial of service by volume, missing security headers with no exploit, reports from
automated scanners without a demonstrated impact, and vulnerabilities in Chrome itself (report those
to Google).

## Safe harbour

We will not take legal action against research done in good faith that follows this policy: test
only against your own accounts and installs, do not access or keep other people's data, and give us
reasonable time to fix the issue before you publish.
