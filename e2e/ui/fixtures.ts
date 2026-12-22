import { randomUUID } from "node:crypto";
import { test as base, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  CreatedInvite,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  Report,
  User,
  Workspace,
  type ReportInput,
} from "@bugnest/shared";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { ReportPage } from "./pages/ReportPage";
import { WorkspacePage, WorkspacesPage } from "./pages/WorkspacePages";

export const PASSWORD = "correct-horse-battery";
export const uniqueEmail = (label = "user") => `${label}-${randomUUID().slice(0, 8)}@test.bugnest.dev`;
const headers = { [CSRF_HEADER]: CSRF_HEADER_VALUE };

export const sampleReport = (overrides: Partial<ReportInput> = {}): ReportInput => ({
  title: "Cart badge does not update after removing an item",
  steps: ["Add two products to the cart", "Open the cart", "Remove one product"],
  expected: "Badge shows 1",
  actual: "Badge still shows 2",
  severity: "minor",
  priority: "medium",
  environment: "Firefox 150",
  ...overrides,
});

/**
 * Setup goes through the API, using `page.request`, which shares cookies with the browser page.
 * So a user created here is already logged in in that page.
 */
export class Seed {
  constructor(private readonly request: APIRequestContext) {}

  async user(label = "user") {
    const email = uniqueEmail(label);
    const res = await this.request.post("/api/auth/register", {
      headers,
      data: { email, password: PASSWORD, name: label },
    });
    expect(res.status(), await res.text()).toBe(201);
    return { ...User.parse(await res.json()), email };
  }

  async workspace(name = "QA team") {
    const res = await this.request.post("/api/workspaces", { headers, data: { name } });
    return Workspace.parse(await res.json());
  }

  async report(workspaceId: string, input: Partial<ReportInput> = {}) {
    const res = await this.request.post(`/api/workspaces/${workspaceId}/reports`, {
      headers,
      data: sampleReport(input),
    });
    return Report.parse(await res.json());
  }

  async invite(workspaceId: string, email: string, role: "member" | "viewer") {
    const res = await this.request.post(`/api/workspaces/${workspaceId}/invites`, { headers, data: { email, role } });
    return CreatedInvite.parse(await res.json());
  }

  async accept(token: string) {
    const res = await this.request.post(`/api/invites/${token}/accept`, { headers });
    expect(res.status(), await res.text()).toBe(200);
  }
}

/** A second person with their own browser context (own cookies), for multi-session tests. */
export async function openSecondSession(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  return { context, page, seed: new Seed(page.request) };
}

type Fixtures = {
  seed: Seed;
  loginPage: LoginPage;
  registerPage: RegisterPage;
  workspacesPage: WorkspacesPage;
  workspacePage: WorkspacePage;
  reportPage: ReportPage;
};

export const test = base.extend<Fixtures>({
  seed: async ({ page }, use) => use(new Seed(page.request)),
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  registerPage: async ({ page }, use) => use(new RegisterPage(page)),
  workspacesPage: async ({ page }, use) => use(new WorkspacesPage(page)),
  workspacePage: async ({ page }, use) => use(new WorkspacePage(page)),
  reportPage: async ({ page }, use) => use(new ReportPage(page)),
});

export { expect, type Page };
