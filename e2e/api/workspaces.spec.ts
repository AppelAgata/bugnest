import { ApiError, CreatedInvite, Member, Workspace } from "@bugnest/shared";
import { z } from "zod";
import { expect, test } from "./fixtures";

test("creator becomes the owner and sees only their own workspaces", async ({ newUser }) => {
  const alice = await newUser("alice");
  const bob = await newUser("bob");
  await alice.api.post("/api/workspaces", { data: { name: "Alice team" } });
  await bob.api.post("/api/workspaces", { data: { name: "Bob team" } });

  const list = z.array(Workspace).parse(await (await alice.api.get("/api/workspaces")).json());

  expect(list.map((w) => w.name)).toEqual(["Alice team"]);
  expect(list[0]!.role).toBe("owner");
});

test.describe("invites", () => {
  test("only the invited email can accept, and only once", async ({ newUser }) => {
    const owner = await newUser("owner");
    const invited = await newUser("invited");
    const intruder = await newUser("intruder");
    const ws = Workspace.parse(await (await owner.api.post("/api/workspaces", { data: { name: "T" } })).json());

    const inv = await owner.api.post(`/api/workspaces/${ws.id}/invites`, {
      data: { email: invited.email, role: "member" },
    });
    const { token } = CreatedInvite.parse(await inv.json());

    expect((await intruder.api.post(`/api/invites/${token}/accept`)).status()).toBe(404);
    const ok = await invited.api.post(`/api/invites/${token}/accept`);
    expect(ok.status()).toBe(200);
    expect(Workspace.parse(await ok.json()).role).toBe("member");
    expect((await invited.api.post(`/api/invites/${token}/accept`)).status()).toBe(404);
  });

  test("a made-up token returns 404", async ({ newUser }) => {
    const user = await newUser();
    expect((await user.api.post("/api/invites/not-a-real-token/accept")).status()).toBe(404);
  });

  test("inviting an existing member returns 409", async ({ team }) => {
    const res = await team.owner.api.post(`/api/workspaces/${team.workspace.id}/invites`, {
      data: { email: team.member.email, role: "viewer" },
    });
    expect(res.status()).toBe(409);
  });

  test("an invite cannot grant the owner role", async ({ team }) => {
    const res = await team.owner.api.post(`/api/workspaces/${team.workspace.id}/invites`, {
      data: { email: "someone@test.bugnest.dev", role: "owner" },
    });
    expect(res.status()).toBe(400);
  });
});

test.describe("members and roles", () => {
  test("members list shows every role", async ({ team }) => {
    const res = await team.viewer.api.get(`/api/workspaces/${team.workspace.id}/members`);
    const members = z.array(Member).parse(await res.json());

    expect(members.map((m) => m.role).sort()).toEqual(["member", "owner", "viewer"]);
  });

  test("owner promotes a viewer, who can then create reports", async ({ team }) => {
    const promote = await team.owner.api.patch(`/api/workspaces/${team.workspace.id}/members/${team.viewer.user.id}`, {
      data: { role: "member" },
    });
    expect(promote.status()).toBe(200);

    const create = await team.viewer.api.post(`/api/workspaces/${team.workspace.id}/reports`, {
      data: {
        title: "Now I can report",
        steps: ["Step"],
        expected: "A",
        actual: "B",
        severity: "minor",
        priority: "low",
      },
    });
    expect(create.status()).toBe(201);
  });

  test("a removed member loses access immediately", async ({ team }) => {
    await team.owner.api.delete(`/api/workspaces/${team.workspace.id}/members/${team.member.user.id}`);
    expect((await team.member.api.get(`/api/reports/${team.report.id}`)).status()).toBe(404);
  });

  test("the last owner cannot step down or leave", async ({ team }) => {
    const url = `/api/workspaces/${team.workspace.id}/members/${team.owner.user.id}`;

    const demote = await team.owner.api.patch(url, { data: { role: "member" } });
    expect(demote.status()).toBe(409);
    expect(ApiError.parse(await demote.json()).error.code).toBe("last_owner");

    const leave = await team.owner.api.delete(url);
    expect(leave.status()).toBe(409);
  });

  test("with a second owner, the first one can leave", async ({ team }) => {
    const ws = `/api/workspaces/${team.workspace.id}/members`;
    await team.owner.api.patch(`${ws}/${team.member.user.id}`, { data: { role: "owner" } });

    expect((await team.owner.api.delete(`${ws}/${team.owner.user.id}`)).status()).toBe(204);
  });

  test("a viewer can leave on their own", async ({ team }) => {
    const res = await team.viewer.api.delete(`/api/workspaces/${team.workspace.id}/members/${team.viewer.user.id}`);
    expect(res.status()).toBe(204);
  });
});
