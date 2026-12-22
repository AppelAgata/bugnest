import { ApiError, User } from "@bugnest/shared";
import { expect, PASSWORD, test, uniqueEmail } from "./fixtures";

test.describe("register", () => {
  test("creates an account and logs the user in @smoke", async ({ newContext }) => {
    const api = await newContext();
    const email = uniqueEmail("new");
    const res = await api.post("/api/auth/register", { data: { email, password: PASSWORD, name: "New User" } });

    expect(res.status()).toBe(201);
    const user = User.parse(await res.json());
    expect(user).toMatchObject({ email, name: "New User" });
    expect(await res.json()).not.toHaveProperty("passwordHash");

    const me = await api.get("/api/me");
    expect(me.status()).toBe(200);
    expect(User.parse(await me.json()).id).toBe(user.id);
  });

  test("treats email case-insensitively and rejects duplicates", async ({ newUser, newContext }) => {
    const existing = await newUser("dup");
    const api = await newContext();
    const res = await api.post("/api/auth/register", {
      data: { email: existing.email.toUpperCase(), password: PASSWORD, name: "Again" },
    });

    expect(res.status()).toBe(409);
    expect(ApiError.parse(await res.json()).error.code).toBe("email_taken");
  });

  for (const [field, data] of [
    ["short password", { email: uniqueEmail(), password: "short", name: "X" }],
    ["invalid email", { email: "not-an-email", password: PASSWORD, name: "X" }],
    ["blank name", { email: uniqueEmail(), password: PASSWORD, name: "   " }],
    ["missing fields", {}],
  ] as const) {
    test(`rejects ${field} with a validation error`, async ({ newContext }) => {
      const api = await newContext();
      const res = await api.post("/api/auth/register", { data });

      expect(res.status()).toBe(400);
      expect(ApiError.parse(await res.json()).error.code).toBe("validation_error");
    });
  }
});

test.describe("login and logout", () => {
  test("logs in with correct credentials and gets a new session id", async ({ newUser, newContext }) => {
    const { email } = await newUser("login");
    const first = await newContext();
    const second = await newContext();

    const a = await first.post("/api/auth/login", { data: { email, password: PASSWORD } });
    const b = await second.post("/api/auth/login", { data: { email, password: PASSWORD } });
    expect(a.status()).toBe(200);
    expect(b.status()).toBe(200);

    const cookieOf = async (ctx: typeof first) =>
      (await ctx.storageState()).cookies.find((c) => c.name === "bugnest_sid")?.value;
    expect(await cookieOf(first)).toBeTruthy();
    expect(await cookieOf(first)).not.toBe(await cookieOf(second));
  });

  test("wrong password and unknown email give the same answer", async ({ newUser, newContext }) => {
    const { email } = await newUser("enum");
    const api = await newContext();

    const wrongPassword = await api.post("/api/auth/login", { data: { email, password: "wrong-password" } });
    const unknownEmail = await api.post("/api/auth/login", {
      data: { email: uniqueEmail("ghost"), password: "wrong-password" },
    });

    expect(wrongPassword.status()).toBe(401);
    expect(unknownEmail.status()).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
  });

  test("locks login after 5 failures, even with the right password", async ({ newUser, newContext }) => {
    const { email } = await newUser("lock");
    const api = await newContext();

    for (let i = 0; i < 5; i++) {
      const res = await api.post("/api/auth/login", { data: { email, password: `wrong-${i}` } });
      expect(res.status()).toBe(401);
    }
    const blocked = await api.post("/api/auth/login", { data: { email, password: PASSWORD } });

    expect(blocked.status()).toBe(429);
    expect(ApiError.parse(await blocked.json()).error.code).toBe("too_many_attempts");
  });

  test("logout ends the session on the server", async ({ newUser }) => {
    const { api } = await newUser("logout");
    const stolenCookie = (await api.storageState()).cookies.find((c) => c.name === "bugnest_sid")!;

    expect((await api.post("/api/auth/logout")).status()).toBe(204);
    expect((await api.get("/api/me")).status()).toBe(401);

    // Replaying the old cookie must not work either.
    const replay = await api.get("/api/me", { headers: { cookie: `bugnest_sid=${stolenCookie.value}` } });
    expect(replay.status()).toBe(401);
  });

  test("a forged session cookie is rejected", async ({ newContext }) => {
    const api = await newContext();
    const res = await api.get("/api/me", { headers: { cookie: "bugnest_sid=forged-token" } });
    expect(res.status()).toBe(401);
  });
});

test.describe("CSRF protection", () => {
  test("state-changing requests without the header are refused", async ({ newUser, newContext }) => {
    const { email } = await newUser("csrf");
    const api = await newContext({ csrf: false });
    const res = await api.post("/api/auth/login", { data: { email, password: PASSWORD } });

    expect(res.status()).toBe(403);
    expect(ApiError.parse(await res.json()).error.code).toBe("csrf_header_missing");
  });

  test("reads work without the header", async ({ newContext }) => {
    const api = await newContext({ csrf: false });
    expect((await api.get("/api/health")).status()).toBe(200);
  });
});
