# Legacy extension changelog (2.x)

This is the original server-based extension. It is frozen at 2.1.0 and superseded by the
local-first 3.0 line. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.1.0] - 2026-12-12 (final 2.x release)

### Fixed
- Nothing is recorded or sent before sign-in and consent.
- Page addresses are sent without query strings or fragments; Google searches are no longer
  captured.
- Google Sign-In works again; passwordless dev login is offered only against a local backend.
- Intervention responses (complied, dismissed, overrode) are recorded.
- WebSocket token no longer in the URL; "Delete my data" restored.

### Changed
- Privacy policy, store listing and README describe exactly what is collected.
- Manifest version corrected to 2.1.0.

## History before 2.1.0

Recorded as it happened; numbering was inconsistent.

| Release | Date | What it was |
| --- | --- | --- |
| v0.9.0-beta | 2026-02-25 | GitHub pre-release; first friends beta, installed unpacked |
| v2.0.0 | 2026-03-21 | GitHub release: AI agents, Redis, WebSocket, new UI |
| 2.0.1, 2.0.2 | 2026-03-21 | Zips committed to `releases/`; the manifest inside still said 1.0.0 |
