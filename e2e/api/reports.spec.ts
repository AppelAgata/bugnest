import { ApiError, Comment, Report } from "@bugnest/shared";
import { z } from "zod";
import { expect, sampleReport, test } from "./fixtures";

test("created report matches the schema and the input @smoke", async ({ team }) => {
  const input = sampleReport({ title: "Search returns nothing for 'hammer'", severity: "critical" });
  const res = await team.member.api.post(`/api/workspaces/${team.workspace.id}/reports`, { data: input });

  expect(res.status()).toBe(201);
  const report = Report.parse(await res.json());
  expect(report).toMatchObject({ ...input, status: "open", version: 1, assignee: null });
  expect(report.createdBy).toEqual({ id: team.member.user.id, name: "member" });
});

test("reports can be filtered by status", async ({ team }) => {
  const url = `/api/workspaces/${team.workspace.id}/reports`;
  const second = Report.parse(await (await team.owner.api.post(url, { data: sampleReport() })).json());
  await team.owner.api.patch(`/api/reports/${second.id}`, { data: { status: "fixed", version: 1 } });

  const fixed = z.array(Report).parse(await (await team.viewer.api.get(`${url}?status=fixed`)).json());
  const open = z.array(Report).parse(await (await team.viewer.api.get(`${url}?status=open`)).json());

  expect(fixed.map((r) => r.id)).toEqual([second.id]);
  expect(open.map((r) => r.id)).toEqual([team.report.id]);
});

test.describe("validation", () => {
  for (const [name, override] of [
    ["empty steps", { steps: [] }],
    ["unknown severity", { severity: "blocker" }],
    ["too short title", { title: "ab" }],
  ] as const) {
    test(`rejects ${name}`, async ({ team }) => {
      const res = await team.member.api.post(`/api/workspaces/${team.workspace.id}/reports`, {
        data: { ...sampleReport(), ...override },
      });
      expect(res.status()).toBe(400);
      expect(ApiError.parse(await res.json()).error.code).toBe("validation_error");
    });
  }

  test("assignee must be a member of the workspace", async ({ team }) => {
    const res = await team.member.api.patch(`/api/reports/${team.report.id}`, {
      data: { assigneeId: team.outsider.user.id, version: 1 },
    });
    expect(res.status()).toBe(400);
  });
});

test.describe("optimistic locking", () => {
  test("an update with a stale version is refused with 409", async ({ team }) => {
    const url = `/api/reports/${team.report.id}`;
    const first = await team.owner.api.patch(url, { data: { status: "in_progress", version: 1 } });
    expect(first.status()).toBe(200);
    expect(Report.parse(await first.json()).version).toBe(2);

    // The member still has version 1 on screen.
    const stale = await team.member.api.patch(url, { data: { status: "wont_fix", version: 1 } });
    expect(stale.status()).toBe(409);
    const body = ApiError.parse(await stale.json());
    expect(body.error).toMatchObject({ code: "version_conflict", details: { currentVersion: 2 } });

    const current = Report.parse(await (await team.member.api.get(url)).json());
    expect(current.status).toBe("in_progress");
  });

  test("assigning a member bumps the version", async ({ team }) => {
    const res = await team.owner.api.patch(`/api/reports/${team.report.id}`, {
      data: { assigneeId: team.member.user.id, version: 1 },
    });
    const report = Report.parse(await res.json());

    expect(report.assignee).toEqual({ id: team.member.user.id, name: "member" });
    expect(report.version).toBe(2);
  });
});

test.describe("comments", () => {
  test("comments come back in order with their authors", async ({ team }) => {
    const url = `/api/reports/${team.report.id}/comments`;
    await team.owner.api.post(url, { data: { body: "Can you add the browser version?" } });
    await team.member.api.post(url, { data: { body: "Chrome 140" } });

    const comments = z.array(Comment).parse(await (await team.viewer.api.get(url)).json());

    expect(comments.map((c) => [c.author?.name, c.body])).toEqual([
      ["owner", "Can you add the browser version?"],
      ["member", "Chrome 140"],
    ]);
  });

  test("comment body is stored as plain text", async ({ team }) => {
    const body = "<img src=x onerror=alert(1)>";
    const res = await team.member.api.post(`/api/reports/${team.report.id}/comments`, { data: { body } });
    expect(Comment.parse(await res.json()).body).toBe(body);
  });
});

test("deleting a report removes it and its comments", async ({ team }) => {
  await team.member.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "Note" } });
  expect((await team.owner.api.delete(`/api/reports/${team.report.id}`)).status()).toBe(204);

  expect((await team.owner.api.get(`/api/reports/${team.report.id}`)).status()).toBe(404);
  expect((await team.owner.api.get(`/api/reports/${team.report.id}/comments`)).status()).toBe(404);
});
