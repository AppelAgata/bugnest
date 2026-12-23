import { ApiError, CreatedShareLink, ShareLink, SharedComment, SharedView, type ShareLinkInput } from "@bugnest/shared";
import type { APIRequestContext } from "@playwright/test";
import { z } from "zod";
import { expect, test, type Team } from "./fixtures";

const createLink = async (api: APIRequestContext, reportId: string, input: ShareLinkInput) => {
  const res = await api.post(`/api/reports/${reportId}/share-links`, { data: input });
  expect(res.status(), await res.text()).toBe(201);
  return CreatedShareLink.parse(await res.json());
};

test.describe("who can manage links", () => {
  const input = { permission: "view", expiresIn: "1d" } as const;
  const cases: Array<[keyof Team & ("owner" | "member" | "viewer" | "outsider") | "anonymous", number]> = [
    ["owner", 201],
    ["member", 201],
    ["viewer", 403],
    ["outsider", 404],
    ["anonymous", 401],
  ];
  for (const [who, status] of cases) {
    test(`${who} creating a link → ${status}`, async ({ team }) => {
      const api = who === "anonymous" ? team.anonymous : team[who].api;
      const res = await api.post(`/api/reports/${team.report.id}/share-links`, { data: input });
      expect(res.status()).toBe(status);
    });
  }

  test("a viewer cannot list or revoke links", async ({ team }) => {
    const link = await createLink(team.member.api, team.report.id, input);
    expect((await team.viewer.api.get(`/api/reports/${team.report.id}/share-links`)).status()).toBe(403);
    expect(
      (await team.viewer.api.delete(`/api/reports/${team.report.id}/share-links/${link.id}`)).status(),
    ).toBe(403);
  });
});

test("a guest with a view link sees the report and comments, without ids or emails @smoke", async ({
  team,
  newContext,
}) => {
  await team.member.api.post(`/api/reports/${team.report.id}/comments`, { data: { body: "Seen on staging" } });
  const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });

  const guest = await newContext();
  const res = await guest.get(`/api/shared/${link.token}`);

  expect(res.status()).toBe(200);
  const view = SharedView.parse(await res.json());
  expect(view.report.title).toBe(team.report.title);
  expect(view.comments.map((c) => [c.authorName, c.body])).toEqual([["member", "Seen on staging"]]);

  const raw = await res.text();
  for (const secret of [team.workspace.id, team.report.id, team.owner.email, team.member.user.id]) {
    expect(raw).not.toContain(secret);
  }
});

test("expiry is set from the chosen duration", async ({ team }) => {
  const before = Date.now();
  const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "7d" });
  const ms = new Date(link.expiresAt).getTime() - before;

  expect(ms).toBeGreaterThan(7 * 24 * 3600 * 1000 - 60_000);
  expect(ms).toBeLessThanOrEqual(7 * 24 * 3600 * 1000 + 60_000);
  expect(link.state).toBe("active");
});

test.describe("guest comments", () => {
  test("a comment link lets a guest comment; members see it marked as a guest", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "comment", expiresIn: "1h" });
    const guest = await newContext();

    const res = await guest.post(`/api/shared/${link.token}/comments`, {
      data: { guestName: "Client QA", body: "Also happens on Safari" },
    });
    expect(res.status()).toBe(201);
    expect(SharedComment.parse(await res.json())).toMatchObject({ authorName: "Client QA", isGuest: true });

    const comments = await (await team.viewer.api.get(`/api/reports/${team.report.id}/comments`)).json();
    expect(comments).toEqual([expect.objectContaining({ author: null, guestName: "Client QA" })]);
  });

  test("a view link cannot be used to comment", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });
    const guest = await newContext();

    const res = await guest.post(`/api/shared/${link.token}/comments`, { data: { guestName: "X", body: "Hi" } });
    expect(res.status()).toBe(403);
  });

  test("guest comments need the CSRF header too", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "comment", expiresIn: "1h" });
    const guest = await newContext({ csrf: false });

    const res = await guest.post(`/api/shared/${link.token}/comments`, { data: { guestName: "X", body: "Hi" } });
    expect(res.status()).toBe(403);
    expect(ApiError.parse(await res.json()).error.code).toBe("csrf_header_missing");
  });

  test("a guest cannot pretend to be a member", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "comment", expiresIn: "1h" });
    const guest = await newContext();

    const res = await guest.post(`/api/shared/${link.token}/comments`, {
      data: { guestName: "Guest", body: "Hi", authorId: team.owner.user.id },
    });
    const comments = await (await team.owner.api.get(`/api/reports/${team.report.id}/comments`)).json();

    expect(res.status()).toBe(201);
    expect(comments[0]).toMatchObject({ author: null, guestName: "Guest" });
  });
});

test.describe("revoking and invalid links", () => {
  test("a revoked link stops working at once and looks like an unknown one", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "comment", expiresIn: "7d" });
    const guest = await newContext();
    expect((await guest.get(`/api/shared/${link.token}`)).status()).toBe(200);

    const revoke = await team.owner.api.delete(`/api/reports/${team.report.id}/share-links/${link.id}`);
    expect(revoke.status()).toBe(204);

    const view = await guest.get(`/api/shared/${link.token}`);
    const comment = await guest.post(`/api/shared/${link.token}/comments`, { data: { guestName: "X", body: "Y" } });
    const unknown = await guest.get(`/api/shared/made-up-token`);
    expect(view.status()).toBe(404);
    expect(comment.status()).toBe(404);
    expect(await view.json()).toEqual(await unknown.json());

    const links = z.array(ShareLink).parse(
      await (await team.member.api.get(`/api/reports/${team.report.id}/share-links`)).json(),
    );
    expect(links.find((l) => l.id === link.id)?.state).toBe("revoked");
  });

  test("the link list never contains tokens", async ({ team }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });
    const res = await team.member.api.get(`/api/reports/${team.report.id}/share-links`);

    expect(await res.text()).not.toContain(link.token);
  });

  test("a link id from another report cannot be revoked through this report", async ({ team }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });
    const otherReport = await team.outsider.api.get("/api/workspaces");
    const [otherWs] = await otherReport.json();
    const rep = await team.outsider.api.post(`/api/workspaces/${otherWs.id}/reports`, {
      data: { title: "Mine", steps: ["s"], expected: "e", actual: "a", severity: "minor", priority: "low" },
    });
    const outsiderReport = await rep.json();

    // The outsider manages their own report, but the link belongs to the team's report.
    const res = await team.outsider.api.delete(`/api/reports/${outsiderReport.id}/share-links/${link.id}`);
    expect(res.status()).toBe(404);
    expect((await team.anonymous.get(`/api/shared/${link.token}`)).status()).toBe(200);
  });

  test("deleting the report kills its links", async ({ team, newContext }) => {
    const link = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });
    await team.owner.api.delete(`/api/reports/${team.report.id}`);

    const guest = await newContext();
    expect((await guest.get(`/api/shared/${link.token}`)).status()).toBe(404);
  });

  test("tokens are long and random", async ({ team }) => {
    const a = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });
    const b = await createLink(team.member.api, team.report.id, { permission: "view", expiresIn: "1h" });

    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 random bytes, base64url
    expect(a.token).not.toBe(b.token);
  });
});
