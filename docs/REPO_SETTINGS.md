# Repository settings

Settings that live in GitHub, not in files, so they have to be turned on by hand. Do them in this
order once, after the pull request that adds the workflows is merged (the branch ruleset can only
pick status checks that have already run). Menu names match GitHub as of December 2026; if a label
has moved, search the settings page for it.

All steps start from the repository page: **Settings** (gear icon in the top bar; if hidden, use the
**⋯** menu).

## 1. Install CodeRabbit

1. Open <https://github.com/apps/coderabbitai> and click **Install** (or **Configure** if it is
   already installed on your account).
2. Pick your personal account, choose **Only select repositories**, select `adaptifocus`, and click
   **Install**.
3. Sign in at <https://app.coderabbit.ai> with GitHub and check that `adaptifocus` is listed.
4. Leave the repository settings in the CodeRabbit dashboard at their defaults: `.coderabbit.yaml`
   in the repository overrides them.
5. Open a test pull request. Note: on the free open-source plan, repositories with fewer than 10
   stars may need a manual start. Comment `@coderabbitai review` on the PR (or click
   **Trigger review** in CodeRabbit's status comment).

## 2. Private vulnerability reporting

1. **Settings** → sidebar section **Security and quality** → **Advanced Security**.
2. Next to **Private vulnerability reporting**, click **Enable**.
3. Check: the **Security and quality** tab now shows **Report a vulnerability**. `SECURITY.md` and
   `CODE_OF_CONDUCT.md` point reporters there.

## 3. Dependabot

1. **Settings** → **Advanced Security**.
2. **Dependency graph**: make sure it is enabled (it is by default on public repositories;
   dependency review needs it).
3. **Dependabot alerts**: click **Enable**.
4. **Dependabot security updates**: click **Enable**.
5. Version updates need no switch: `.github/dependabot.yml` turns them on. Check
   **Insights** → **Dependency graph** → **Dependabot** after the first Monday.

## 4. Secret scanning and push protection

1. **Settings** → **Advanced Security**.
2. Next to **Secret Protection**, click **Enable** (free for public repositories).
3. In the **Secret Protection** section, next to **Push protection**, click **Enable**.

## 5. Code scanning (CodeQL): keep "default setup" off

This repository uses the **advanced** setup in `.github/workflows/codeql.yml` (it also scans the
workflow files and runs the `security-extended` queries). GitHub rejects advanced-setup results
while default setup is on, so:

1. **Settings** → **Advanced Security** → **Code scanning** → **CodeQL analysis**.
2. If it says **Default setup** is enabled, open the **⋯** menu next to it and choose
   **Disable CodeQL** (or **Switch to advanced**, then close the generated workflow without
   committing it, since ours already exists).
3. Optional: leave **Copilot Autofix** on; it only suggests fixes on alerts.

## 6. Actions

1. **Settings** → **Actions** → **General**.
2. Under **Actions permissions**, keep **Allow all actions and reusable workflows**, and tick
   **Require actions to be pinned to a full-length commit SHA**. Every workflow here is already
   pinned; Dependabot keeps the pins current.
3. Under **Fork pull request workflows from outside collaborators**, choose
   **Require approval for all external contributors**.
4. Under **Workflow permissions**, choose **Read repository contents and packages permissions**,
   and untick **Allow GitHub Actions to create and approve pull requests**. Click **Save**.

## 7. Pull request merge options

1. **Settings** → **General** → **Pull Requests**.
2. Untick **Allow merge commits** and **Allow rebase merging**; keep **Allow squash merging** ticked
   and set its default message to **Pull request title** (the title is a conventional commit).
3. Tick **Always suggest updating pull request branches** and
   **Automatically delete head branches**.

## 8. Branch ruleset for `main`

1. **Settings** → sidebar **Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**.
2. **Ruleset name**: `main`. **Enforcement status**: **Active**.
3. **Bypass list**: leave empty. (If you ever need an emergency path, add **Repository admin** and
   set it to **For pull requests only**, not **Always allow**.)
4. **Target branches** → **Add target** → **Include default branch**.
5. Under **Branch rules**, tick:
   1. **Restrict deletions**.
   2. **Require linear history**.
   3. **Require a pull request before merging**, then:
      - **Required approvals**: `0` while you are the only maintainer (GitHub does not let you
        approve your own PR). Raise it to `1` and tick **Require review from Code Owners** as soon
        as a second maintainer joins; Scorecard's Code-Review check counts this.
      - Tick **Dismiss stale pull request approvals when new commits are pushed**.
      - Tick **Require conversation resolution before merging**.
      - **Allowed merge methods**: **Squash** only.
   4. **Require status checks to pass**, tick **Require branches to be up to date before merging**,
      then **Add checks** and add each of these exactly (they are the job names):
      - `backend`
      - `dashboard`
      - `extension`
      - `extension-legacy`
      - `Analyze (javascript-typescript)`
      - `Analyze (python)`
      - `Analyze (actions)`
      - `dependency-review`
      - `trufflehog`

      For each, set the source to **GitHub Actions** rather than **any source**, so another app
      cannot satisfy the check.
   5. **Block force pushes**.
   6. Optional: **Require code scanning results**, tool **CodeQL**, security alerts **High or
      higher**.
6. Click **Create**.
7. Check: open a test PR and confirm the nine checks appear as **Required**.

The CodeRabbit check is not in the list on purpose: it is advisory, and it can be rate-limited on
the free plan. Scorecard runs only on `main` and on a schedule, so it is not a PR check either.

## 9. Labels

**Issues** → **Labels** → **New label**: create `beta` (the Beta bug form applies it). `bug` and
`enhancement` exist by default.

## 10. After setup

1. Run the Scorecard workflow once (**Actions** → **Scorecard** → wait for the push run, or push to
   `main`), then check **Security and quality** → **Code scanning** for its findings.
2. Optional: add the Scorecard badge to the README:
   `[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/PrageethBanuka/adaptifocus/badge)](https://scorecard.dev/viewer/?uri=github.com/PrageethBanuka/adaptifocus)`
3. Add a top-level `LICENSE` file. The README says MIT, but there is no licence file, so GitHub and
   Scorecard treat the code as unlicensed.

## References

- CodeRabbit plans and open-source limits: <https://docs.coderabbit.ai/management/plans>
- Private vulnerability reporting: <https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configuring-private-vulnerability-reporting-for-a-repository>
- Push protection: <https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection>
- Rulesets: <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository>
- Available ruleset rules: <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets>
- SHA pinning policy: <https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/>
- Scorecard Action: <https://github.com/ossf/scorecard-action>
