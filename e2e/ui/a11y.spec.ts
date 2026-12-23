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

  test("shared report page for guests", async ({ page, seed, browser, baseURL }) => {
    await seed.user("a11y");
    const ws = await seed.workspace();
    const report = await seed.report(ws.id);
    const res = await page.request.post(`/api/reports/${report.id}/share-links`, {
      headers: { "x-requested-with": "bugnest" },
      data: { permission: "comment", expiresIn: "1h" },
    });
    const { token } = await res.json();

    const guestContext = await browser.newContext({ baseURL });
    const guest = await guestContext.newPage();
    await guest.goto(`/s/${token}`);
    await expect(guest.getByRole("form", { name: "Guest comment" })).toBeVisible();
    expect(await axe(guest)).toEqual([]);
    await guestContext.close();
  });

  test("AI draft review panel", async ({ page, seed }) => {
    await seed.user("a11y");
    const ws = await seed.workspace();
    await page.goto(`/w/${ws.id}`);
    await page.getByRole("button", { name: "Draft with AI" }).click();
    await page.getByLabel("Describe the bug in your own words").fill("The cart total is wrong after a discount code.");
    await page.getByRole("button", { name: "Generate draft" }).click();
    await expect(page.getByRole("region", { name: "Review AI draft" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
});
