import { expect, test } from "@playwright/test";

test("app loads and reaches the API @smoke", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(page.getByTestId("api-status")).toHaveText(/API: ok, database: ok/);
});
