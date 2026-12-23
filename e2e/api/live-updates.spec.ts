import { ReportStreamEvent, SharedStreamEvent, CreatedShareLink } from "@bugnest/shared";
import { expect, test } from "./fixtures";
import { openStream } from "./sse";

test.describe("member stream", () => {
  test("a viewer gets status changes and comments made by others @smoke", async ({ team }) => {
    const stream = await openStream(`/api/reports/${team.report.id}/events`, team.viewer.api);
    expect(stream.status).toBe(200);
    expect(stream.contentType).toContain("text/event-stream");
    await stream.next("ready");

    await team.owner.api.patch(`/api/reports/${team.report.id}`, { data: { status: "fixed", version: 1 } });
    const updated = ReportStreamEvent.parse(await stream.next("report.updated"));
    expect(updated).toMatchObject({ report: { status: "fixed", version: 2 } });

    await team.member.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "Verified on staging" } });
    const comment = ReportStreamEvent.parse(await stream.next("comment.created"));
    expect(comment).toMatchObject({ comment: { body: "Verified on staging", author: { name: "member" } } });
    stream.close();
  });

  test("events of other reports are not sent", async ({ team }) => {
    const other = await team.owner.api.post(`/api/workspaces/${team.workspace.id}/reports`, {
      data: { title: "Other report", steps: ["s"], expected: "e", actual: "a", severity: "minor", priority: "low" },
    });
    const otherId = (await other.json()).id as string;
    const stream = await openStream(`/api/reports/${team.report.id}/events`, team.viewer.api);
    await stream.next("ready");

    await team.owner.api.post(`/api/reports/${otherId}/comments`, { data: { body: "Not for you" } });
    await team.owner.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "For you" } });

    const event = ReportStreamEvent.parse(await stream.next("comment.created"));
    expect(event).toMatchObject({ comment: { body: "For you" } });
    stream.close();
  });

  for (const [who, status] of [
    ["outsider", 404],
    ["anonymous", 401],
  ] as const) {
    test(`${who} cannot open the stream (${status})`, async ({ team }) => {
      const api = who === "anonymous" ? undefined : team[who].api;
      const stream = await openStream(`/api/reports/${team.report.id}/events`, api);
      expect(stream.status).toBe(status);
    });
  }

  test("a removed member's open stream is closed", async ({ team }) => {
    const stream = await openStream(`/api/reports/${team.report.id}/events`, team.member.api);
    await stream.next("ready");

    await team.owner.api.delete(`/api/workspaces/${team.workspace.id}/members/${team.member.user.id}`);

    await stream.next("access.lost");
    await stream.ended();
  });

  test("a role change that keeps access does not close the stream", async ({ team }) => {
    const stream = await openStream(`/api/reports/${team.report.id}/events`, team.viewer.api);
    await stream.next("ready");

    await team.owner.api.patch(`/api/workspaces/${team.workspace.id}/members/${team.viewer.user.id}`, {
      data: { role: "member" },
    });
    await team.owner.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "Still here?" } });

    await stream.next("comment.created");
    expect(stream.types()).not.toContain("access.lost");
    stream.close();
  });

  test("deleting the report tells everyone watching and closes the stream", async ({ team }) => {
    const stream = await openStream(`/api/reports/${team.report.id}/events`, team.viewer.api);
    await stream.next("ready");

    await team.owner.api.delete(`/api/reports/${team.report.id}`);

    await stream.next("report.deleted");
    await stream.ended();
  });
});

test.describe("guest stream", () => {
  const share = async (api: Parameters<typeof openStream>[1], reportId: string, permission: "view" | "comment") => {
    const res = await api!.post(`/api/reports/${reportId}/share-links`, { data: { permission, expiresIn: "1h" } });
    return CreatedShareLink.parse(await res.json());
  };

  test("a guest gets updates without ids or emails", async ({ team }) => {
    const link = await share(team.member.api, team.report.id, "view");
    const stream = await openStream(`/api/shared/${link.token}/events`);
    await stream.next("ready");

    await team.owner.api.patch(`/api/reports/${team.report.id}`, { data: { status: "in_progress", version: 1 } });
    await team.owner.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "Working on it" } });

    const updated = SharedStreamEvent.parse(await stream.next("report.updated"));
    const comment = await stream.next("comment.created");
    expect(updated).toMatchObject({ report: { status: "in_progress" } });
    expect(comment).toMatchObject({ comment: { authorName: "owner", body: "Working on it" } });
    expect(JSON.stringify(comment)).not.toContain(team.owner.user.id);
    expect(JSON.stringify(updated)).not.toContain(team.workspace.id);
    stream.close();
  });

  test("revoking the link closes the guest's open stream at once", async ({ team }) => {
    const link = await share(team.member.api, team.report.id, "comment");
    const stream = await openStream(`/api/shared/${link.token}/events`);
    await stream.next("ready");

    await team.member.api.delete(`/api/reports/${team.report.id}/share-links/${link.id}`);

    await stream.next("link.closed");
    await stream.ended();
    expect((await openStream(`/api/shared/${link.token}/events`)).status).toBe(404);
  });

  test("a made-up token cannot open a stream", async () => {
    expect((await openStream(`/api/shared/not-a-token/events`)).status).toBe(404);
  });
});
