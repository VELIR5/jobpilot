# Changelog

## [0.2.2] — Portable boards and verified delivery

- Move boards between the web and offline editions with a preview and duplicate-safe merge. Browse follow-ups chronologically, export filtered events, and confirm navigation away from unsaved edits.
- Download original resumes, switch confirmed versions and delete unreferenced attachments. Detect changes made in another window.
- Mark manual applications complete or reopen them independently of mail receipts. Prepare matching rules once per user request.
- Keep incomplete or interrupted deliveries for manual review. Verify selections against the current resume, preferences and posting. Tighten merchant checks and distinguish detached orders awaiting review.
- Reuse exact cited pages, validate feed responses and prevent stale entries from returning on a conditional refresh.
- Read PDF, DOCX and Chinese plain text with bounded document expansion. Retire the legacy simulated delivery path and verify attachment ownership before dispatch.
- Load smaller summaries on the dashboard and WeChat. Paginate mobile lists and ignore responses from previous login sessions.
- **Upgrade required for private sites.** Generate a salted gate before switching. Keep the original session secret. Update web and WeChat clients together. See the [launch guide](docs/LAUNCH.md).
- Add isolated SQLite and provider fixtures, Linux deployment tests, Chrome workflow checks and an unprivileged container smoke test.

## [0.2.1] — Launch controls and posting moderation

- Separate personal tools, catalog discovery and email delivery. New example installations start in tools-only mode.
- Limit Google permissions when application email is disabled. Require operator-approved HTTPS hosts for collector-derived recipients.
- Add job reporting on web and WeChat, with an owner review queue and persistent suppression before sending or displaying postings.
- See [launch controls](docs/LAUNCH.md) for upgrade defaults.

## [0.2.0] — Personal job search workspace

- Added a single-file offline edition with local tracking, calendar export and JSON backup/restore.
- Added a public browser-only comparison, candidate dashboard, web and WeChat opportunity tracking, stage history, notes and calendar export.
- Replaced direct email entry with mailbox verification and expiring, revocable sessions. Old sessions and legacy links require fresh verification. Rotate the shared site gate before upgrading.
- Added privacy controls, structured export, account deletion, owner diagnostics and optional one-time Alipay checkout. Sales stay off by default.
- Improved ranking, source checks, conditional feed requests, city coverage, matching history, send quotas, mail previews and safeguards for changed postings.
- Added an Ashby adapter for authorized boards, deployment preflight, a Docker recipe and independent release status reporting.
- Update the web app and mini-program together. See [migration and launch](docs/LAUNCH.md) for configuration and provider acceptance.

### Earlier changes since 0.1.0

- Added bilingual public-project documentation and repository governance files.
- Added CI validation for TypeScript, tests, production builds, and mini-program
  source files.
- Added explicit repository metadata and a Node.js runtime requirement.
- Replaced click-triggered model web search with a scheduled, bounded job
  catalog fed by configured public ATS, JSON, RSS, or Atom sources.
- Added deterministic freshness, expiry, deduplication, retention, and catalog
  status reporting for user and mini-program matching.
- Removed fabricated seed vacancies and the unused model-search runtime path.

## [0.1.0] - 2026-09-04

- Delivered the Next.js H5 flow for email access, resume parsing, preferences,
  matching, job selection, and application tracking.
- Added the native WeChat mini-program client and shared Bearer-session APIs.
- Added verified-source search boundaries, pagination, filtering, and explicit
  manual-handling states.
- Kept real email submission behind user confirmation and configured sending
  credentials.
