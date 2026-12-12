# Backend changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.1.0] - 2026-12-12

### Fixed
- App crashed at import (`require_user` not imported in events routes).
- Removed the Gemini call: `gemini-2.0-flash` was shut down on 2026-06-01 and every call had
  been failing silently.
- A distracting title on a mixed site was rated neutral after visiting study sites.
- Google sign-in verified the wrong token type; it now verifies the extension's OAuth access
  token (audience and verified email checked).

### Security
- `/classify` requires a signed-in user who consented.
- WebSocket token moved from the URL to the first message; user checked against the database.
- Admin routes and `POST /ml/retrain` need `X-Admin-Key`; disabled when unset.
- CORS limited to configured extension IDs; trusted proxies and Sentry sampling from env.
- Event ingest strips URL query strings and ignores other users' session ids.

### Changed
- `DELETE /auth/data` also removes feedback, streaks and the account.
- Version is read from `pyproject.toml`; dev dependencies split into `requirements-dev.txt`.

## History before 2.1.0

The API reported version 0.3.0 while the extension it served was released as 2.0.0
(GitHub release, 2026-03-21). There were no separate backend releases.
