import type { APIRequestContext, APIResponse } from "@playwright/test";
import { ApiError } from "@bugnest/shared";
import { expect, sampleReport, test, uniqueEmail, type Team } from "./fixtures";

/**
 * Permission matrix: every action is tried by every kind of caller.
 * Rule: no session → 401; not a member → 404 (existence is not revealed); member with too low a role → 403.
 */
type Caller = "owner" | "member" | "viewer" | "outsider" | "anonymous";
type Action = { name: string; run: (api: APIRequestContext, t: Team) => Promise<APIResponse> };

const actions: Array<Action & { expected: Record<Caller, number> }> = [
  {
    name: "view workspace",
    run: (api, t) => api.get(`/api/workspaces/${t.workspace.id}`),
    expected: { owner: 200, member: 200, viewer: 200, outsider: 404, anonymous: 401 },
  },
  {
    name: "list members",
    run: (api, t) => api.get(`/api/workspaces/${t.workspace.id}/members`),
    expected: { owner: 200, member: 200, viewer: 200, outsider: 404, anonymous: 401 },
  },
  {
    name: "list reports",
    run: (api, t) => api.get(`/api/workspaces/${t.workspace.id}/reports`),
    expected: { owner: 200, member: 200, viewer: 200, outsider: 404, anonymous: 401 },
  },
  {
    name: "view report",
    run: (api, t) => api.get(`/api/reports/${t.report.id}`),
    expected: { owner: 200, member: 200, viewer: 200, outsider: 404, anonymous: 401 },
  },
  {
    name: "list comments",
    run: (api, t) => api.get(`/api/reports/${t.report.id}/comments`),
    expected: { owner: 200, member: 200, viewer: 200, outsider: 404, anonymous: 401 },
  },
  {
    name: "create report",
    run: (api, t) => api.post(`/api/workspaces/${t.workspace.id}/reports`, { data: sampleReport() }),
    expected: { owner: 201, member: 201, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "update report",
    run: (api, t) => api.patch(`/api/reports/${t.report.id}`, { data: { status: "in_progress", version: 1 } }),
    expected: { owner: 200, member: 200, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "comment on report",
    run: (api, t) => api.post(`/api/reports/${t.report.id}/comments`, { data: { body: "Reproduced" } }),
    expected: { owner: 201, member: 201, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "delete report",
    run: (api, t) => api.delete(`/api/reports/${t.report.id}`),
    expected: { owner: 204, member: 403, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "invite someone",
    run: (api, t) =>
      api.post(`/api/workspaces/${t.workspace.id}/invites`, { data: { email: uniqueEmail(), role: "viewer" } }),
    expected: { owner: 201, member: 403, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "change a member's role",
    run: (api, t) =>
      api.patch(`/api/workspaces/${t.workspace.id}/members/${t.viewer.user.id}`, { data: { role: "member" } }),
    expected: { owner: 200, member: 403, viewer: 403, outsider: 404, anonymous: 401 },
  },
  {
    name: "remove another member",
    run: (api, t) => api.delete(`/api/workspaces/${t.workspace.id}/members/${t.member.user.id}`),
    // The member removing "another member" is removing themselves here, which is allowed (leaving).
    expected: { owner: 204, member: 204, viewer: 403, outsider: 404, anonymous: 401 },
  },
];

const callers: Caller[] = ["owner", "member", "viewer", "outsider", "anonymous"];

for (const action of actions) {
  test.describe(action.name, () => {
    for (const caller of callers) {
      const status = action.expected[caller];
      test(`${caller} → ${status}`, async ({ team }) => {
        const api = caller === "anonymous" ? team.anonymous : team[caller].api;
        const res = await action.run(api, team);

        expect(res.status(), await res.text()).toBe(status);
        if (status >= 400) {
          const body = ApiError.parse(await res.json());
          const code = { 401: "unauthorized", 403: "forbidden", 404: "not_found" }[status];
          expect(body.error.code).toBe(code);
        }
      });
    }
  });
}

test("404 for a non-member looks the same as for an id that does not exist", async ({ team }) => {
  const real = await team.outsider.api.get(`/api/reports/${team.report.id}`);
  const fake = await team.outsider.api.get(`/api/reports/does-not-exist`);

  expect(real.status()).toBe(404);
  expect(fake.status()).toBe(404);
  expect(await real.json()).toEqual(await fake.json());
});
