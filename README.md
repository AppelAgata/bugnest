# BugNest

[![CI](https://github.com/AppelAgata/bugnest/actions/workflows/ci.yml/badge.svg)](https://github.com/AppelAgata/bugnest/actions/workflows/ci.yml)

A small bug-tracking workspace with an AI assistant that turns a rough bug description into a structured bug report and test cases. Built to be tested: roles, expiring share links, live updates across sessions, a REST API and an LLM feature with its own evaluation.

**Status:** milestone M0 (project skeleton). See the [design document](docs/DESIGN.md) for the full plan.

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

## Tests and checks

```bash
npm run lint
npm run typecheck
npm run test:unit      # Vitest, in-memory database
npx playwright install chromium
npm run test:e2e       # starts the API and the web app, then runs Playwright
```

## Decisions so far

- **One schema, three users.** Response shapes live in `packages/shared` as zod schemas. The API types its handlers with them, the web app parses responses with them, and the tests validate responses with them, so a contract change breaks the build instead of a user.
- **SQLite for now.** No database server and no Docker, so the app runs with `npm install` and every test run starts from a clean database. Prisma makes a later switch to Postgres a configuration change.
- **One error shape.** Every error returns `{ error: { code, message } }`.

## License

[MIT](LICENSE)
