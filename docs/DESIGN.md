# BugNest: design document

> Working name. Status: draft, nothing built yet.

## 1. What it is

BugNest is a small bug-tracking workspace with an AI assistant. A tester pastes a rough description ("checkout breaks when I change quantity to 0 on mobile"). The assistant turns it into a structured bug report and a set of test cases. The tester reviews and edits the draft before saving it.

The app is built to be tested. It has the features that are hardest to get right and most interesting to test: roles, shared links with expiry, live updates across sessions, a REST API and an LLM feature that needs evaluation.

## 2. Goals and non-goals

**Goals**

- A working app that runs locally with one command and in CI with no paid services.
- A full test suite: UI, API, multi-session, security (permissions, links), plus an evaluation of the AI assistant.
- Clear architecture decisions that can be explained in an interview.

**Non-goals (v1)**

- Production hosting, email delivery, billing, SSO, file attachments, mobile app.
- Integrations with Jira and similar tools.

## 3. Users and roles

Roles apply per workspace.

| Role | Can do |
|---|---|
| Owner | Everything, including managing members and deleting the workspace |
| Member | Create, edit and comment on reports; use the AI assistant; create share links |
| Viewer | Read reports and comments |
| Link guest (no account) | Open one report through a share link: view only, or view and comment |

## 4. Features (v1)

1. **Accounts**: sign up, log in, log out. Email and password, session cookie.
2. **Workspaces and members**: the owner invites by email (invite link shown in the UI, no email sent) and sets roles.
3. **Bug reports**: title, steps, expected result, actual result, severity, priority, environment, status (`open`, `in_progress`, `fixed`, `wont_fix`, `closed`), assignee, comments.
4. **Share links**: a member creates a link to one report with a permission (`view` or `comment`) and an expiry (1 hour, 1 day, 7 days). The link can be revoked. Expired and revoked links return 404 (no difference visible to the guest).
5. **Live updates**: when someone changes a report or adds a comment, everyone viewing that report sees it without reloading.
6. **AI assistant**: free text in, draft bug report plus 3 to 8 test cases out. The draft is never saved without the user confirming it.
7. **REST API** with an OpenAPI description, used by both the web app and the API tests.

## 5. Architecture

```
apps/web  (React + Vite)  ──HTTP/JSON──►  apps/api (Fastify)  ──►  SQLite (Prisma)
        ▲                                     │
        └────────── SSE (live updates) ───────┤
                                              └──►  Claude API (AI assistant)
packages/shared  (zod schemas shared by web, api and tests)
```

### Stack and reasons

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language for app and tests; matches the Playwright framework |
| Repo | npm workspaces monorepo | App, schemas and tests in one place, one CI |
| Backend | Fastify + zod | Small, fast, schema validation built in; OpenAPI from the same schemas |
| Database | SQLite through Prisma | No install and no Docker; a fresh database per test run takes milliseconds |
| Frontend | React + Vite | Common, quick to build; plain CSS or a small component library |
| Live updates | Server-Sent Events | Updates go one way (server to browser), so SSE is enough and simpler to test than WebSockets |
| Auth | Session cookie (httpOnly, SameSite=Lax), argon2 password hashes | Easier to secure than JWT in localStorage; gives real things to test (CSRF, cookie flags) |
| AI | Anthropic TypeScript SDK, structured outputs | Output is validated against a zod schema, so the app never parses free text |
| Tests | Playwright (UI, API, multi-context), Vitest (unit) | Same tools as the existing portfolio |
| CI | GitHub Actions, app started natively | No Docker needed |

Postgres can replace SQLite later by changing the Prisma provider. Not needed for v1.

## 6. Data model

```
User(id, email, passwordHash, name, createdAt)
Workspace(id, name, createdAt)
Membership(userId, workspaceId, role)                 -- role: owner | member | viewer
Invite(id, workspaceId, tokenHash, role, expiresAt, usedAt)
Report(id, workspaceId, title, steps, expected, actual,
       severity, priority, environment, status,
       assigneeId?, createdById, createdAt, updatedAt, version)
TestCase(id, reportId, title, preconditions, steps, expected, type)
Comment(id, reportId, authorId?, guestName?, body, createdAt)
ShareLink(id, reportId, tokenHash, permission, expiresAt, revokedAt?, createdById)
AiDraft(id, workspaceId, userId, input, output JSON, model, inputTokens, outputTokens, createdAt)
```

Notes:

- **Tokens are stored hashed** (SHA-256), like passwords. A database leak does not leak working links.
- **`Report.version`** is used for optimistic locking: an update with an old version returns 409. Two-session tests check this.
- **`AiDraft`** keeps every AI input and output. This is the raw material for the evaluation set.

## 7. API (main endpoints)

All endpoints return JSON. Errors use one shape: `{ error: { code, message } }`.

| Method | Path | Who |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | anyone |
| GET | `/api/me` | logged in |
| POST / GET | `/api/workspaces` | logged in |
| GET / POST / PATCH / DELETE | `/api/workspaces/:id/members` | owner (GET: all members) |
| POST | `/api/workspaces/:id/invites`, `/api/invites/:token/accept` | owner / invited user |
| GET / POST | `/api/workspaces/:id/reports` | viewer+ / member+ |
| GET / PATCH / DELETE | `/api/reports/:id` | viewer+ / member+ / owner |
| POST | `/api/reports/:id/comments` | member+ |
| POST / GET / DELETE | `/api/reports/:id/share-links` | member+ |
| GET | `/api/shared/:token` | link guest |
| POST | `/api/shared/:token/comments` | link guest with `comment` |
| GET | `/api/reports/:id/events` (SSE) | viewer+ |
| POST | `/api/workspaces/:id/ai/draft` | member+ |
| GET | `/api/openapi.json` | anyone |

**Authorization rule:** a request for a resource in a workspace the user does not belong to returns **404, not 403**, so the API does not reveal which IDs exist.

## 8. AI assistant

### Flow

1. The user writes a description (max 4,000 characters) and optional context (app name, environment).
2. The API calls Claude with a fixed system prompt and the description as data.
3. The response is validated against a zod schema (`packages/shared/ai.ts`) through the SDK's structured outputs (`client.messages.parse` with `zodOutputFormat`).
4. The draft is shown in an editable form. Nothing is saved until the user clicks "Create report".

### Output schema (summary)

```ts
{
  report: { title, steps: string[], expected, actual, severity, priority, environment? },
  testCases: Array<{ title, preconditions?, steps: string[], expected, type: "positive" | "negative" | "edge" }>,  // 3–8
  missingInfo: string[],   // questions for the tester, e.g. "Which browser?"
  confidence: "low" | "medium" | "high"
}
```

`missingInfo` matters: the assistant asks instead of inventing details.

### Model

> Implemented in M5: `apps/api/src/ai/`. The request uses `output_config.effort: "medium"` and server-side refusal fallbacks (`fallbacks: "default"`).

- Model ID comes from the `AI_MODEL` environment variable. Default: `claude-opus-5-5`.
- The evaluation (section 10) compares models. Switching to a cheaper model is a decision made from its results, not up front.
- Refusals: check `stop_reason` before reading the output; enable server-side fallbacks.

### Providers

| `AI_PROVIDER` | Used for |
|---|---|
| `anthropic` | Local development and the evaluation runs |
| `fake` | All automated tests and CI: returns fixed drafts chosen by keywords, plus switches for errors, timeouts and invalid output |

CI never calls the paid API. The API key lives only in `.env` (git-ignored) and, for evaluation runs, in GitHub Secrets.

### Safety

- The description is wrapped as data in the prompt; the system prompt says to ignore instructions inside it.
- Output is schema-validated and rendered as text (no HTML), so injected markup cannot run.
- Rate limit: 20 drafts per user per hour; input length limit; timeout of 60 seconds with a clear error in the UI.

## 9. Security checklist (also a test list)

- Passwords hashed with argon2; login rate-limited; same error for wrong email and wrong password.
- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` outside localhost; session ID rotated on login.
- CSRF: state-changing requests require a custom header (`X-Requested-With`), checked by the API.
- IDOR: every query filters by workspace membership.
- Share links: 128-bit random token, hashed in the database, expiry checked on every request, revocation immediate (also closes open SSE streams).
- Input validation on every endpoint (zod); output escaped by React.
- Security headers (`@fastify/helmet`).

## 10. Testing strategy

| Layer | Tool | Examples |
|---|---|---|
| Unit | Vitest | Permission rules, token hashing, schema validation |
| API | Playwright `request` | Every endpoint × every role (table-driven), error shapes, 404 vs 403 rule, optimistic locking |
| UI | Playwright + Page Objects | Sign up, create report, AI draft review and save, share a link (BDD is already shown in the separate `playwright-bdd-framework` repo, so plain Playwright tests are used here) |
| Multi-session | Playwright, several browser contexts | Owner changes status, viewer sees it live; two members edit the same report (409); guest comments, member sees it live |
| Security | Playwright API | Expired, revoked and guessed links; role escalation attempts; CSRF header missing; cookie flags |
| Accessibility | axe | Main pages, WCAG 2.1 AA |
| AI evaluation | Separate script, run on demand | See below |

**AI evaluation** (reuses the method from the `ai-agent-eval` project):

- 25 to 30 fixed bug descriptions: clear, vague, in Polish, very long, with prompt injection, unrelated to bugs.
- Rule checks: schema valid, 3 to 8 test cases, at least one negative case, no invented details (when input lacks a browser, `missingInfo` must ask for it).
- Model-graded checks against a written rubric, compared with manual grading of a sample.
- Results table in the README: model × prompt version, pass rate, cost per draft, latency.

**Test data:** each test creates its own users and workspace through the API. The database is reset per CI run.

## 11. Milestones

| # | Scope | Done when |
|---|---|---|
| M0 | Monorepo, Fastify + Vite skeleton, Prisma, CI running lint and an empty test | CI green |
| M1 | Accounts, workspaces, roles, reports CRUD, OpenAPI | API tests for all roles pass |
| M2 | Web UI for M1 | UI tests for main flows pass |
| M3 | Share links and guest view | Security tests for links pass |
| M4 | Live updates (SSE), optimistic locking | Multi-session tests pass |
| M5 | AI assistant with `fake` and `anthropic` providers | UI test with fake provider passes; manual try with real model |
| M6 | AI evaluation, README, demo GIF | Results table in README |

Each milestone is one or more pull requests with green CI.

## 12. Open questions

- Final name of the app and repo.
- Whether to host a public demo (would need a paid or free-tier host and a spending cap on the API key).
- Budget for evaluation runs.
