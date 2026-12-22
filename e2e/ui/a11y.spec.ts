import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./fixtures";

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test.describe("accessibility (WCAG 2.1 AA, axe)", () => {
  test("login page", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });

  test("workspace page with reports and members", async ({ page, seed }) => {
    await seed.user("a11y");
    const ws = await seed.workspace();
    await seed.report(ws.id);
    await page.goto(`/w/${ws.id}`);
    await expect(page.getByRole("table")).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });

  test("report page with comments", async ({ page, seed }) => {
    await seed.user("a11y");
    const ws = await seed.workspace();
    const report = await seed.report(ws.id);
    await page.goto(`/reports/${report.id}`);
    await page.getByLabel("Add a comment").fill("A comment");
    await page.getByRole("button", { name: "Post comment" }).click();
    await expect(page.getByRole("list", { name: "Comments" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
});
