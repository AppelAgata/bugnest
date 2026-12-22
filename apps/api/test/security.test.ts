import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, csrf, sessionCookie } from "./helpers.js";

describe("security basics", () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => (t = await createTestApp({ secureCookies: true })));
  afterAll(() => t.close());

  it("session cookie is HttpOnly, SameSite=Lax and Secure", async () => {
    const res = await t.app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: csrf,
      payload: { email: "cookie@test.io", password: "password123", name: "Cookie" },
    });
    const c = res.cookies.find((x) => x.name === "bugnest_sid");

    expect(res.statusCode).toBe(201);
    expect(c).toMatchObject({ httpOnly: true, sameSite: "Lax", secure: true, path: "/" });
  });

  it("stores only a hash of the session token", async () => {
    const res = await t.app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: csrf,
      payload: { email: "hash@test.io", password: "password123", name: "Hash" },
    });
    const token = sessionCookie(res).split("=")[1]!;
    const sessions = await t.db.session.findMany();

    expect(sessions.some((s) => s.tokenHash === token)).toBe(false);
    expect(sessions.every((s) => /^[0-9a-f]{64}$/.test(s.tokenHash))).toBe(true);
  });

  it("stores passwords as argon2 hashes", async () => {
    const user = await t.db.user.findUniqueOrThrow({ where: { email: "hash@test.io" } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("rejects state-changing requests without the CSRF header", async () => {
    const res = await t.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "hash@test.io", password: "password123" },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("csrf_header_missing");
  });

  it("sends security headers", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/health" });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });
});
