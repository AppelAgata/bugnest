import { expect, test } from "@playwright/test";

test("home page shows API status @smoke", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "BugNest" })).toBeVisible();
  await expect(page.getByTestId("api-status")).toHaveText(/API: ok, database: ok/);
});
