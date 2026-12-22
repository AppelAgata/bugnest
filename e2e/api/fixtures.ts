import { randomUUID } from "node:crypto";
import { test as base, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";
import {
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  CreatedInvite,
  Report,
  User,
  Workspace,
  type ReportInput,
  type Role,
} from "@bugnest/shared";

export const API_URL = process.env.API_URL ?? "http://127.0.0.1:3000";
export const PASSWORD = "correct-horse-battery";

export type Actor = { api: APIRequestContext; user: User; email: string };

/** A workspace with one person in every role, an outsider and one report. */
export type Team = {
  workspace: Workspace;
  report: Report;
  owner: Actor;
  member: Actor;
  viewer: Actor;
  outsider: Actor;
  anonymous: APIRequestContext;
};

export const uniqueEmail = (label = "user") => `${label}-${randomUUID().slice(0, 8)}@test.bugnest.dev`;

export const sampleReport = (overrides: Partial<ReportInput> = {}): ReportInput => ({
  title: "Checkout total ignores quantity",
  steps: ["Add a product to the cart", "Change quantity to 3", "Open checkout"],
  expected: "Total is 3 × price",
  actual: "Total is 1 × price",
  severity: "major",
  priority: "high",
  environment: "Chrome 140, Windows 11",
  ...overrides,
});

type Fixtures = {
  /** Creates request contexts and disposes them after the test. */
  newContext: (opts?: { csrf?: boolean }) => Promise<APIRequestContext>;
  /** Registers a new user. The returned context carries their session cookie. */
  newUser: (label?: string) => Promise<Actor>;
  /** Owner invites `actor` with `role`; `actor` accepts. */
  addToWorkspace: (owner: Actor, workspaceId: string, actor: Actor, role: Exclude<Role, "owner">) => Promise<void>;
  team: Team;
};

export const test = base.extend<Fixtures>({
  newContext: async ({}, use) => {
    const created: APIRequestContext[] = [];
    await use(async ({ csrf = true } = {}) => {
      const ctx = await pwRequest.newContext({
        baseURL: API_URL,
        extraHTTPHeaders: csrf ? { [CSRF_HEADER]: CSRF_HEADER_VALUE } : {},
      });
      created.push(ctx);
      return ctx;
    });
    await Promise.all(created.map((c) => c.dispose()));
  },

  newUser: async ({ newContext }, use) => {
    await use(async (label = "user") => {
      const api = await newContext();
      const email = uniqueEmail(label);
      const res = await api.post("/api/auth/register", { data: { email, password: PASSWORD, name: label } });
      expect(res.status(), await res.text()).toBe(201);
      return { api, email, user: User.parse(await res.json()) };
    });
  },

  addToWorkspace: async ({}, use) => {
    await use(async (owner, workspaceId, actor, role) => {
      const inv = await owner.api.post(`/api/workspaces/${workspaceId}/invites`, { data: { email: actor.email, role } });
      expect(inv.status(), await inv.text()).toBe(201);
      const { token } = CreatedInvite.parse(await inv.json());
      const acc = await actor.api.post(`/api/invites/${token}/accept`);
      expect(acc.status(), await acc.text()).toBe(200);
    });
  },

  team: async ({ newUser, newContext, addToWorkspace }, use) => {
    const [owner, member, viewer, outsider] = await Promise.all([
      newUser("owner"),
      newUser("member"),
      newUser("viewer"),
      newUser("outsider"),
    ]);
    const ws = await owner.api.post("/api/workspaces", { data: { name: "QA team" } });
    const workspace = Workspace.parse(await ws.json());
    await addToWorkspace(owner, workspace.id, member, "member");
    await addToWorkspace(owner, workspace.id, viewer, "viewer");
    // The outsider owns a different workspace, so they are a real, logged-in user.
    await outsider.api.post("/api/workspaces", { data: { name: "Other team" } });

    const rep = await owner.api.post(`/api/workspaces/${workspace.id}/reports`, { data: sampleReport() });
    const report = Report.parse(await rep.json());
    const anonymous = await newContext();

    await use({ workspace, report, owner, member, viewer, outsider, anonymous });
  },
});

export { expect };
