# Releasing AdaptiFocus

One trunk, one version number per component, every release built by CI from a tag.

## Components and where their version lives

| Component | Version lives in | Tag | Notes |
| --- | --- | --- | --- |
| Extension 3.x | `extension/package.json` | `extension-vX.Y.Z[-beta.N]` | Built with WXT; see version mapping below |
| Legacy extension 2.x | frozen at 2.1.0 | `legacy-extension-v2.1.0` | No further releases |
| Backend API | `backend/pyproject.toml` (`main.py` reads it) | `backend-vX.Y.Z` | Serves legacy 2.x only |
| Dashboard | `dashboard/package.json` | none for now | Ships again with Pro sync |

Never type a version number anywhere else.

## Version rules (Semantic Versioning)

- **Patch** (3.0.1): bug fixes only.
- **Minor** (3.1.0): new features, settings or permissions that keep saved data working.
- **Major** (4.0.0): breaking changes to stored data or to behaviour users rely on.
- **Betas** count up before a minor or major: `3.1.0-beta.1`, `3.1.0-beta.2`, … then `3.1.0`.
- A rebrand keeps counting in the current line; it never resets the version.

## Chrome version mapping

Chrome accepts only 1–4 dot-separated integers that increase with every upload, so the
extension's build maps the SemVer string:

| package.json | manifest `version` | manifest `version_name` | Store listing |
| --- | --- | --- | --- |
| `3.0.0-beta.4` | `3.0.0.4` | `3.0.0-beta.4` | AdaptiFocus BETA (Unlisted) |
| `3.0.0` | `3.0.0` | `3.0.0` | AdaptiFocus (public) |

The beta and public listings are separate store items with separate version histories.
Never promote a beta build in place on the public listing.

## Branches

- `main` is the only long-lived branch. It is protected: pull request, green CI, squash merge.
- Work on short-lived `feat/…`, `fix/…` or `chore/…` branches with conventional commits.

## Cutting a release

1. Update the component's `CHANGELOG.md`: move items from "Unreleased" to a new version
   section, written from the conventional-commit log.
2. Bump the version in its single source (above) in the same pull request.
3. After merge: `git tag extension-v3.0.0-beta.1 && git push origin extension-v3.0.0-beta.1`.
4. CI checks the tag matches the version, runs the tests, builds the zip and creates a
   GitHub Release (marked pre-release for betas).
5. Upload that zip, unchanged, to the matching Chrome Web Store listing.

## History before this guide

Versions before 3.0 were inconsistent (manifest 1.0.0 shipped inside zips named 2.0.x, an API
reporting 0.3.0). They are recorded as they happened in `extension-legacy/CHANGELOG.md` and
`backend/CHANGELOG.md`; git history is not rewritten.
