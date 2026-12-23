import type { Browser } from "@playwright/test";
import { expect, openSecondSession, test, type Page } from "./fixtures";
import { ReportPage } from "./pages/ReportPage";

async function createLinkInUi(page: Page, access: "View only" | "View and comment", expires = "1 day") {
  const form = page.getByRole("form", { name: "New share link" });
  await form.getByLabel("Access").selectOption({ label: access });
  await form.getByLabel("Expires after").selectOption({ label: expires });
  await form.getByRole("button", { name: "Create link" }).click();
  return page.getByLabel("Share link", { exact: true }).inputValue();
}

/** A guest: a fresh browser with no account and no cookies. */
async function openAsGuest(browser: Browser, baseURL: string, link: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto(link);
  return { context, page };
}

test("a guest opens a view link; after it is revoked the page says the link is gone @smoke", async ({
  page,
  seed,
  browser,
  baseURL,
}) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id, { title: "Shared with the client" });
  await new ReportPage(page).goto(report.id);

  const link = await createLinkInUi(page, "View only");
  expect(link).toMatch(/\/s\/[\w-]{43}$/);

  const guest = await openAsGuest(browser, baseURL!, link);
  await expect(guest.page.getByRole("heading", { name: "Shared with the client" })).toBeVisible();
  await expect(guest.page.getByRole("note")).toContainText("This link works until");
  await expect(guest.page.getByRole("form", { name: "Guest comment" })).toHaveCount(0);
  await expect(guest.page.getByRole("button", { name: "Log out" })).toHaveCount(0);

  const links = page.getByRole("table", { name: "Share links" });
  await links.getByRole("button", { name: "Revoke" }).click();
  await expect(links.getByRole("row").nth(1)).toContainText("Revoked");

  // No reload: the open page is told live that the link was closed.
  await expect(guest.page.getByRole("heading", { name: "Link not available" })).toBeVisible();
  await expect(guest.page.getByText("Shared with the client")).toHaveCount(0);
  await guest.context.close();
});

test("a guest comments through a comment link and the team sees it as a guest comment", async ({
  page,
  seed,
  browser,
  baseURL,
}) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  const reportPage = new ReportPage(page);
  await reportPage.goto(report.id);
  const link = await createLinkInUi(page, "View and comment", "1 hour");

  const guest = await openAsGuest(browser, baseURL!, link);
  const form = guest.page.getByRole("form", { name: "Guest comment" });
  await form.getByLabel("Your name").fill("Client QA");
  await form.getByLabel("Comment").fill("Happens on my iPhone too");
  await form.getByRole("button", { name: "Post comment" }).click();
  await expect(guest.page.getByRole("list", { name: "Comments" })).toContainText("Happens on my iPhone too");

  await page.reload();
  const comment = reportPage.comments.filter({ hasText: "Happens on my iPhone too" });
  await expect(comment).toContainText("Client QA");
  await expect(comment.locator(".badge")).toHaveText("guest");
  await guest.context.close();
});

test("a made-up share link shows the 'not available' page", async ({ browser, baseURL }) => {
  const guest = await openAsGuest(browser, baseURL!, "/s/this-is-not-a-real-token");
  await expect(guest.page.getByRole("alert")).toContainText("expired, was revoked, or never existed");
  await guest.context.close();
});

test("a viewer does not see the sharing panel", async ({ seed, browser, baseURL }) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  const viewer = await openSecondSession(browser, baseURL!);
  const viewerUser = await viewer.seed.user("viewer");
  await viewer.seed.accept((await seed.invite(ws.id, viewerUser.email, "viewer")).token);

  await viewer.page.goto(`/reports/${report.id}`);
  await expect(viewer.page.getByRole("heading", { name: report.title })).toBeVisible();
  await expect(viewer.page.getByRole("form", { name: "New share link" })).toHaveCount(0);
  await viewer.context.close();
});
