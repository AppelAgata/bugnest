# BugNest

[![CI](https://github.com/AppelAgata/bugnest/actions/workflows/ci.yml/badge.svg)](https://github.com/AppelAgata/bugnest/actions/workflows/ci.yml)

A small bug-tracking workspace with an AI assistant that turns a rough bug description into a structured bug report and test cases. Built to be tested: roles, expiring share links, live updates across sessions, a REST API and an LLM feature with its own evaluation.

**Status:** milestones M1–M4 done: accounts, workspaces, roles, invites, bug reports, comments, expiring share links and live updates across sessions. The AI assistant (M5) is next. See the [design document](docs/DESIGN.md) for the full plan.

## Stack

| Part | Tools |
|---|---|
| API | Node.js, TypeScript, Fastify, zod |
| Database | SQLite through Prisma (no install needed) |
| Web | React, Vite |
| Tests | Vitest (unit), Playwright (API and UI) |
| CI | GitHub Actions |

## Structure

```
apps/api         Fastify REST API, Prisma schema and migrations
apps/web         React web app
packages/shared  zod schemas shared by the API, the web app and the tests
e2e              Playwright tests (API and UI)
docs             Design document
```

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env
npm run dev            # API on :3000, web app on http://localhost:5173
```

API documentation (OpenAPI, generated from the zod schemas): http://localhost:3000/api/docs

## Tests and checks

```bash
npm run lint
npm run typecheck
npm run test:unit      # Vitest, each file on its own migrated SQLite copy
npx playwright install chromium
npm run test:e2e       # starts the API and the web app, then runs Playwright
```

## What the tests cover

| Suite | Where | What |
|---|---|---|
| Unit and integration | `apps/api/test` (Vitest) | Role ranking, login limiter, cookie flags, hashed tokens and passwords, CSRF, security headers, OpenAPI |
| API | `e2e/api` (Playwright) | Registration, login, logout, lockout, invites, roles, reports, comments, optimistic locking |
| Permission matrix | `e2e/api/permissions.spec.ts` | 12 actions × 5 callers (owner, member, viewer, outsider, anonymous) |
| UI | `e2e/ui` (Playwright, Page Objects) | Sign up, login redirects, reports, comments, what each role sees, deleting |
| Multi-session | `e2e/ui/multi-session.spec.ts` | Owner invites, teammate joins from a second browser; two people edit the same report and the second gets a conflict warning |
| Share links | `e2e/api/share-links.spec.ts`, `e2e/ui/share-links.spec.ts`, `apps/api/test/share-links.test.ts` | Who can create and revoke links, guest view without ids or emails, guest comments, view-only links, revoked, expired and made-up tokens, rate limit |
| Live updates | `e2e/api/live-updates.spec.ts`, `e2e/ui/live-updates.spec.ts`, `apps/api/test/live-updates.test.ts` | Status changes and comments appear in another browser without reload; a removed member and a revoked guest are cut off at once; deleted report; no ids leak to guests; streams clean up after disconnect |
| Accessibility | `e2e/ui/a11y.spec.ts` | axe, WCAG 2.1 AA, on the login, workspace, report and shared report pages |

Every test creates its own users and workspace through the API, so tests run in parallel and in any order. UI tests seed data with `page.request`, which shares cookies with the page, so the seeded user is already logged in.

## Decisions so far

- **One schema, three users.** Response shapes live in `packages/shared` as zod schemas. The API types its handlers with them, the web app parses responses with them, and the tests validate responses with them, so a contract change breaks the build instead of a user.
- **SQLite for now.** No database server and no Docker, so the app runs with `npm install` and every test run starts from a clean database. Prisma makes a later switch to Postgres a configuration change.
- **One error shape.** Every error returns `{ error: { code, message } }`.
- **401, 403 or 404.** No session gives 401. A user who is not a member of the workspace gets 404, the same answer as for an id that does not exist, so the API does not reveal what exists. A member whose role is too low gets 403.
- **Session cookie, not JWT.** The cookie is `HttpOnly` and `SameSite=Lax`, and only a SHA-256 hash of the session id is stored. Logging out deletes the session on the server, so an old cookie stops working.
- **CSRF header.** Every state-changing request must send `X-Requested-With: bugnest`. A cross-site form cannot add that header.
- **Optimistic locking.** Each report has a `version`. An update with an old version returns 409, so two people editing at once cannot overwrite each other without noticing.
- **Joining needs a click.** Opening an invite link changes nothing; the user presses "Join workspace". A GET request never changes data.
- **Share links.** A member can share one report with someone who has no account: view only, or view and comment, for 1 hour, 1 day or 7 days. The token (256 bits) is shown once and stored only as a hash. Expired, revoked and made-up tokens all return the same 404. Shared responses send `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, and guests see no ids or emails. Guest comments are limited to 20 per link per hour.
- **Live updates with Server-Sent Events.** Updates only go from server to browser, so SSE is enough and simpler than WebSockets. The bus sends only ids; each open stream loads the data itself and checks permissions again on every event, so a member removed from the workspace or a guest whose link is revoked stops getting data at once. The bus is in memory, which fits one server process; several processes would need a shared channel such as Postgres LISTEN/NOTIFY.
- **No silent overwrite with live data.** Quick changes (status, assignee) use the latest version, which live updates keep current. A save from the edit form uses the version from when the form was opened, so if someone changed the report meanwhile, the save is refused with a warning.
- **Login lockout.** After 5 failed logins for an email within 15 minutes, login is refused with 429. A wrong password and an unknown email return the same answer.

## License

[MIT](LICENSE)
