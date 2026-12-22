import { afterAll, describe, expect, it } from "vitest";
import { ApiError, HealthResponse } from "@bugnest/shared";
import { buildApp } from "../src/app.js";
import { createDb } from "../src/db.js";

describe("GET /api/health", () => {
  const db = createDb("file::memory:");
  const app = buildApp(db);

  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("returns ok with a reachable database", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });

    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toMatchObject({ status: "ok", database: "ok" });
  });

  it("returns the shared error shape for unknown routes", async () => {
    const res = await app.inject({ method: "GET", url: "/api/nope" });

    expect(res.statusCode).toBe(404);
    expect(ApiError.parse(res.json()).error.code).toBe("not_found");
  });
});
