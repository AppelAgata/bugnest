import type { Browser } from "@playwright/test";
import { expect, openSecondSession, test, type Page, type Seed } from "./fixtures";
import { ReportPage } from "./pages/ReportPage";

/** Owner in `page`, a second person (member or viewer) in their own browser. */
type Ctx = { seed: Seed; page: Page; browser: Browser; baseURL: string | undefined };

async function twoPeople({ seed, page, browser, baseURL }: Ctx, role: "member" | "viewer") {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id, { title: "Live report" });
  const other = await openSecondSession(browser, baseURL!);
  const otherUser = await other.seed.user(role);
  await other.seed.accept((await seed.invite(ws.id, otherUser.email, role)).token);

  const ownerView = new ReportPage(page);
  const otherView = new ReportPage(other.page);
  await ownerView.goto(report.id);
  await otherView.goto(report.id);
  return { ws, report, other, otherUser, ownerView, otherView };
}

test("a status change appears for a viewer without reloading @smoke", async ({ seed, page, browser, baseURL }) => {
  const fixtures = { seed, page, browser, baseURL };
  const { other, ownerView, otherView } = await twoPeople(fixtures, "viewer");

  await ownerView.setStatus("in_progress");

  await expect(other.page.locator(".badge").first()).toHaveText("In progress");
  await expect(otherView.detail("Severity")).toBeVisible();
  await other.context.close();
});

test("a comment appears for the owner while the member types it in another browser", async ({ seed, page, browser, baseURL }) => {
  const fixtures = { seed, page, browser, baseURL };
  const { other, ownerView, otherView } = await twoPeople(fixtures, "member");

  await otherView.comment("Fixed in build 1.4.2");

  await expect(ownerView.comments).toHaveCount(1);
  await expect(ownerView.comments.first()).toContainText("Fixed in build 1.4.2");
  await other.context.close();
});

test("a member removed from the workspace sees 'No access' at once", async ({ seed, page, browser, baseURL }) => {
  const fixtures = { seed, page, browser, baseURL };
  const { ws, other, otherUser, otherView } = await twoPeople(fixtures, "member");

  const res = await fixtures.page.request.delete(`/api/workspaces/${ws.id}/members/${otherUser.id}`, {
    headers: { "x-requested-with": "bugnest" },
  });
  expect(res.status()).toBe(204);

  await expect(otherView.goneMessage).toHaveText("You no longer have access to this report.");
  await expect(other.page.getByText("Live report")).toHaveCount(0);
  await other.context.close();
});

test("people viewing a report are told when it is deleted", async ({ seed, page, browser, baseURL }) => {
  const fixtures = { seed, page, browser, baseURL };
  const { other, ownerView, otherView } = await twoPeople(fixtures, "viewer");

  fixtures.page.once("dialog", (d) => d.accept());
  await ownerView.deleteButton.click();

  await expect(otherView.goneMessage).toHaveText("Someone deleted this report while you were viewing it.");
  await other.context.close();
});

test("a guest sees a new comment from the team without reloading", async ({ seed, page, browser, baseURL }) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  const res = await page.request.post(`/api/reports/${report.id}/share-links`, {
    headers: { "x-requested-with": "bugnest" },
    data: { permission: "view", expiresIn: "1h" },
  });
  const { token } = await res.json();

  const guestContext = await browser.newContext({ baseURL });
  const guest = await guestContext.newPage();
  await guest.goto(`/s/${token}`);
  await expect(guest.getByTestId("live-status")).toHaveText("Live");

  const ownerView = new ReportPage(page);
  await ownerView.goto(report.id);
  await ownerView.comment("We are looking into it");

  await expect(guest.getByRole("list", { name: "Comments" })).toContainText("We are looking into it");
  await guestContext.close();
});
