# JobPilot

[![CI](https://github.com/VELIR5/jobpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/VELIR5/jobpilot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/github/package-json/v/VELIR5/jobpilot)](https://github.com/VELIR5/jobpilot)

[简体中文](README.zh-CN.md) · [Live demo](https://job.vcrelay.com) · [Issues](https://github.com/VELIR5/jobpilot/issues)

JobPilot is a Chinese-language job search workspace for individual candidates. Track opportunities, compare postings with a confirmed resume, review recipients, and plan follow-ups across the web and WeChat clients.

[Releases](https://github.com/VELIR5/jobpilot/releases) · [Launch guide](docs/LAUNCH.md) · [Product research](docs/MARKET.md) · [Changelog](CHANGELOG.md)

![JobPilot welcome screen](data/screenshots/workspace-web.png)

## Standalone download

Open `JobPilot-0.2.2-Offline.html` from [Releases](https://github.com/VELIR5/jobpilot/releases) in a modern browser, or run `npm run build:offline`. The offline tracker stores the board in browser storage where available, with a temporary fallback. Export a JSON backup before moving the file. There is no account sync, job discovery, email or payment in this edition.

**Upgrading a private site?** Run `npm run gate:set` with a protected copy of the operator's `.env` and switch to the new scrypt gate at cutover. Keep the original session secret. Upgrade the WeChat client with its server. See the [upgrade checklist](docs/LAUNCH.md).

## Version 0.2.2

The example configuration starts in personal workspace mode. Catalog discovery and application delivery have separate opt-in controls. Operators can review reports and suspend a posting. See [launch controls](docs/LAUNCH.md).

- Try a browser-only keyword comparison on `/welcome`. No account or file upload is needed.
- Verify mailbox ownership with a one-time code or Google OAuth. Sessions are revocable and expire after seven days.
- Save jobs without uploading a resume. Sort follow-ups by date, filter the list and export its appointments in a single calendar file.
- Transfer a board between offline and web with JSON. The import preview shows the record count. Merging keeps existing records with the same ID.
- Manage uploaded originals from the profile and switch between confirmed resumes. A queued task stays linked to the version reviewed when creating it.
- Confirm PDF, DOCX or TXT resume details before matching. Choose between unseen jobs and a fresh ranking that includes previously viewed opportunities.
- Check application details and preview outgoing mail. WeChat can queue reviewed tasks. Only the web interface offers the send action.
- Export structured personal data, revoke sessions and delete an account. First-time WeChat linking requires a five-minute code from the web profile.
- Optional Alipay payments unlock a 30-day preparation pass. Sales are off by default and self-hosted mode includes these tools.

The hosted service may run an earlier build. Check `npm run release:status` separately. Review [deployment requirements](docs/LAUNCH.md) before switching authentication or enabling sales.

## Safety boundaries

JobPilot deliberately favors an honest incomplete result over a fabricated one.

- External job feeds and vacancy content are untrusted input.
- A job must pass the configured source, URL, city, and schema checks before it
  becomes a formal result.
- The system never guesses a hiring email, company, vacancy, URL, qualification,
  or delivery result.
- A vacancy without a directly verified application email remains a manual or
  official-portal action; it is not auto-emailed.
- Real email submission requires user selection, final confirmation, valid
  sending configuration, and an idempotent application task.
- Tests and CI use mocks and do not send real email or search a user's resume.
- The project does not bypass login, CAPTCHA, rate limits, access controls, or
  site rules.

## Requirements

- Node.js 22.16 or newer. Node 22 is required for the built-in SQLite runtime.
- npm with network access to install the locked dependencies.
- For recommendations, at least one authorized job feed configured by the
  administrator in `config/job-feeds.json`, or an explicitly configured
  background web collector.
- Google Cloud OAuth credentials only if Google login is enabled.
- WeChat mini-program credentials only if the mini-program login exchange is
  enabled.
- Resend credentials for email verification and central delivery. Configure at least one login provider.

## Local development

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Set the login provider, site access mode, public origin and session secret.
npm run preflight
npm run db:push
npm run dev
```

Open `http://localhost:3000`. The `.env` file, database, uploads, and logs are
ignored by Git and must never be committed.

For a self-hosted deployment, the catalog scheduler uses:

| Variable | Purpose |
| --- | --- |
| `JOBPILOT_SESSION_SECRET` | Protects session digests and encrypted grants. Keep this stable. |
| `JOBPILOT_ACCESS_PASSWORD_HASH` | Salted scrypt gate. Use `npm run gate:set` for private installations. |
| `JOBPILOT_PUBLIC_SIGNUP` | Set to 1 to skip the site gate. Identity verification remains required. |
| `JOBPILOT_CATALOG_REFRESH_MINUTES` | Background refresh interval; defaults to 60 minutes. |
| `JOBPILOT_CATALOG_STALE_HOURS` | How long an unseen vacancy remains searchable; defaults to 48 hours. |
| `JOBPILOT_CATALOG_MAX_ACTIVE_JOBS` | Active catalog size limit; defaults to 5,000. |
| `JOBPILOT_JOB_FEEDS` | Optional inline JSON feed configuration; otherwise `config/job-feeds.json` is used. |

All supported variables and security notes are listed in [`.env.example`](.env.example).
See [`docs/JOB_CATALOG.md`](docs/JOB_CATALOG.md) for administrator feed
configuration. End users of the hosted application do not need to configure
these values.

## Release files

Use a clean Git checkout with support for `git archive --mtime`. After installing the locked dependencies, run `npm run package:release` to build the three downloads and `SHA256SUMS.txt` under `output/release/v<version>/`. Packaging reads the tracked server and WeChat source from the current commit. A downloaded server ZIP runs independently of Git. Use `npm run build:offline` in the extracted directory to recreate just the HTML.

## Production start

```powershell
npm ci
npm run db:push
npm run build
npm run start
```

`next start` loads the production build once at startup. After changing server
code or environment configuration, rebuild and restart the process. Put the
application behind HTTPS and a deployment-specific access control layer; a
tunnel only supplies transport and does not replace authentication or tenant
isolation.

The server starts the catalog scheduler automatically. A separate long-running
worker is also available for process managers:

```powershell
npm run catalog:worker
```

Production releases can be synchronized from a CI-tested `master` commit by a
credential-free, systemd-managed pull task on the existing Debian Linux origin. See
[`docs/PRODUCTION_DEPLOYMENT.md`](docs/PRODUCTION_DEPLOYMENT.md). The Cloudflare
record remains a proxy in front of the persistent Node origin; no Cloudflare API
or GitHub token is required by the deployment workflow.

## WeChat mini-program

1. Import [`miniapp/`](miniapp/) into WeChat Developer Tools.
2. Replace the placeholder AppID in `project.config.json` with your own AppID.
3. Set the production HTTPS API origin in [`miniapp/config.js`](miniapp/config.js).
4. Configure the API origin as a legal request and upload domain in WeChat.
5. Run `npm run check:miniapp` before device testing.

The mini-program package contains no mail key, database, resume, or
server session secret. Real WeChat login, upload, navigation, and device
acceptance still require WeChat Developer Tools and a real device.

## License and security

JobPilot is released under the [MIT License](LICENSE). Security issues should
be reported privately to the repository owner.
