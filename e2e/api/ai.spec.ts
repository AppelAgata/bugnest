import { AiDraft, ApiError, Report } from "@bugnest/shared";
import { expect, test } from "./fixtures";

const description = "Changing the quantity to 0 in the cart on Chrome 140 makes the total negative. Error says nothing.";

test.describe("who can use the AI assistant", () => {
  for (const [who, status] of [
    ["owner", 201],
    ["member", 201],
    ["viewer", 403],
    ["outsider", 404],
    ["anonymous", 401],
  ] as const) {
    test(`${who} → ${status}`, async ({ team }) => {
      const api = who === "anonymous" ? team.anonymous : team[who].api;
      const res = await api.post(`/api/workspaces/${team.workspace.id}/ai/drafts`, { data: { description } });
      expect(res.status()).toBe(status);
    });
  }
});

test("a draft matches the contract and becomes a report with test cases @smoke", async ({ team }) => {
  const res = await team.member.api.post(`/api/workspaces/${team.workspace.id}/ai/drafts`, {
    data: { description, appName: "Toolshop" },
  });
  const draft = AiDraft.parse(await res.json());
  expect(draft.output.report.environment).toContain("Chrome 140");

  const create = await team.member.api.post(`/api/workspaces/${team.workspace.id}/reports`, {
    data: { ...draft.output.report, testCases: draft.output.testCases, aiDraftId: draft.id },
  });
  const report = Report.parse(await create.json());
  expect(create.status()).toBe(201);
  expect(report.fromAiDraft).toBe(true);
  expect(report.testCases.map((t) => t.title)).toEqual(draft.output.testCases.map((t) => t.title));
});

test("a draft from another workspace cannot be attached to a report", async ({ team }) => {
  const ws = await (await team.outsider.api.get("/api/workspaces")).json();
  const res = await team.outsider.api.post(`/api/workspaces/${ws[0].id}/ai/drafts`, { data: { description } });
  const foreign = AiDraft.parse(await res.json());

  const create = await team.member.api.post(`/api/workspaces/${team.workspace.id}/reports`, {
    data: { ...foreign.output.report, aiDraftId: foreign.id },
  });
  expect(create.status()).toBe(400);
});

test.describe("failures are clear and safe", () => {
  for (const [marker, status, code] of [
    ["[fake:error]", 502, "ai_unavailable"],
    ["[fake:refuse]", 422, "ai_refused"],
    ["[fake:invalid]", 502, "ai_invalid_output"],
    ["[fake:timeout]", 504, "ai_timeout"],
  ] as const) {
    test(`${marker} → ${status} ${code}`, async ({ team }) => {
      const res = await team.member.api.post(`/api/workspaces/${team.workspace.id}/ai/drafts`, {
        data: { description: `Login button does nothing ${marker}` },
      });
      expect(res.status()).toBe(status);
      expect(ApiError.parse(await res.json()).error.code).toBe(code);
    });
  }

  test("a too short description is rejected before calling the AI", async ({ team }) => {
    const res = await team.member.api.post(`/api/workspaces/${team.workspace.id}/ai/drafts`, {
      data: { description: "broken" },
    });
    expect(res.status()).toBe(400);
  });

  test("status endpoint shows which provider runs (fake in tests)", async ({ team }) => {
    const res = await team.member.api.get("/api/ai/status");
    expect(await res.json()).toEqual({ provider: "fake", model: "fake-v1" });
  });
});
