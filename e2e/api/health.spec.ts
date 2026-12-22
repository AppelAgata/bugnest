import { HealthResponse } from "@bugnest/shared";
import { expect, test } from "./fixtures";

test("health endpoint reports ok @smoke", async ({ newContext }) => {
  const api = await newContext();
  const res = await api.get("/api/health");

  expect(res.status()).toBe(200);
  expect(HealthResponse.parse(await res.json())).toMatchObject({ status: "ok", database: "ok" });
});
