import { expect, test } from "@playwright/test";
import { HealthResponse } from "@bugnest/shared";

test("API health endpoint reports ok @smoke", async ({ request }) => {
  const res = await request.get("/api/health");

  expect(res.status()).toBe(200);
  expect(HealthResponse.parse(await res.json())).toMatchObject({ status: "ok", database: "ok" });
});

test("home page shows API status @smoke", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "BugNest" })).toBeVisible();
  await expect(page.getByTestId("api-status")).toHaveText(/API: ok, database: ok/);
});
