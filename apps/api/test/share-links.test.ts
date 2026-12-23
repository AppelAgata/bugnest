import { CreatedShareLink, Report, SharedView, Workspace } from "@bugnest/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RateLimiter } from "../src/security/rate-limiter.js";
import { createTestApp, csrf, sessionCookie } from "./helpers.js";

describe("share links", () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let cookie: string;
  let report: Report;

  const as = (extra: Record<string, string> = {}) => ({ ...csrf, cookie, ...extra });
  const share = async (permission: "view" | "comment") => {
    const res = await t.app.inject({
      method: "POST",
      url: `/api/reports/${report.id}/share-links`,
      headers: as(),
      payload: { permission, expiresIn: "1h" },
    });
    expect(res.statusCode).toBe(201);
    return CreatedShareLink.parse(res.json());
  };

  beforeAll(async () => {
    t = await createTestApp({ guestCommentLimiter: new RateLimiter(2, 60_000) });
    const reg = await t.app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: csrf,
      payload: { email: "sharer@test.io", password: "password123", name: "Sharer" },
    });
    cookie = sessionCookie(reg);
    const ws = Workspace.parse(
      (await t.app.inject({ method: "POST", url: "/api/workspaces", headers: as(), payload: { name: "W" } })).json(),
    );
    const rep = await t.app.inject({
      method: "POST",
      url: `/api/workspaces/${ws.id}/reports`,
      headers: as(),
      payload: { title: "Shared bug", steps: ["a"], expected: "b", actual: "c", severity: "minor", priority: "low" },
    });
    report = Report.parse(rep.json());
  });
  afterAll(() => t.close());

  it("expires after its time: the same 404 as an unknown token", async () => {
    const link = await share("view");
    expect((await t.app.inject({ method: "GET", url: `/api/shared/${link.token}` })).statusCode).toBe(200);

    // Move the expiry into the past instead of waiting an hour.
    await t.db.shareLink.update({ where: { id: link.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await t.app.inject({ method: "GET", url: `/api/shared/${link.token}` });
    const unknown = await t.app.inject({ method: "GET", url: "/api/shared/unknown-token" });

    expect(expired.statusCode).toBe(404);
    expect(expired.json()).toEqual(unknown.json());

    const list = await t.app.inject({ method: "GET", url: `/api/reports/${report.id}/share-links`, headers: as() });
    expect(list.json().find((l: { id: string }) => l.id === link.id).state).toBe("expired");
  });

  it("stores only a hash of the token", async () => {
    const link = await share("view");
    const row = await t.db.shareLink.findUniqueOrThrow({ where: { id: link.id } });

    expect(row.tokenHash).not.toBe(link.token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("shared responses are not cached and send no referrer", async () => {
    const link = await share("view");
    const res = await t.app.inject({ method: "GET", url: `/api/shared/${link.token}` });

    expect(SharedView.parse(res.json()).permission).toBe("view");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
  });

  it("limits guest comments per link", async () => {
    const link = await share("comment");
    const post = () =>
      t.app.inject({
        method: "POST",
        url: `/api/shared/${link.token}/comments`,
        headers: csrf,
        payload: { guestName: "Guest", body: "Hi" },
      });

    expect((await post()).statusCode).toBe(201);
    expect((await post()).statusCode).toBe(201);
    const third = await post();
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe("rate_limited");
  });
});

describe("RateLimiter", () => {
  it("frees capacity when the window passes", () => {
    let now = 0;
    const limiter = new RateLimiter(1, 100, () => now);
    expect(limiter.tryConsume("k")).toBe(true);
    expect(limiter.tryConsume("k")).toBe(false);
    now = 101;
    expect(limiter.tryConsume("k")).toBe(true);
  });
});
