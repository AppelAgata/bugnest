import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApiError, HealthResponse } from "@bugnest/shared";
import { createTestApp } from "./helpers.js";

describe("system endpoints", () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => (t = await createTestApp()));
  afterAll(() => t.close());

  it("GET /api/health returns ok with a reachable database", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/health" });

    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toMatchObject({ status: "ok", database: "ok" });
  });

  it("unknown routes return the shared error shape", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/nope" });

    expect(res.statusCode).toBe(404);
    expect(ApiError.parse(res.json()).error.code).toBe("not_found");
  });

  it("GET /api/openapi.json describes the main endpoints", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/openapi.json" });
    const doc = res.json() as { openapi: string; paths: Record<string, unknown> };

    expect(res.statusCode).toBe(200);
    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(["/api/auth/login", "/api/workspaces/{workspaceId}/reports", "/api/reports/{reportId}"]),
    );
  });
});
