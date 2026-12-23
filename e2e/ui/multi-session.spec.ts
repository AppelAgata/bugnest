import { expect, openSecondSession, test } from "./fixtures";
import { ReportPage } from "./pages/ReportPage";
import { WorkspacePage } from "./pages/WorkspacePages";

test("owner invites a teammate who joins from their own browser", async ({ seed, page, browser, baseURL }) => {
  await seed.user("owner");
  const ws = await seed.workspace("Invite team");
  const teammate = await openSecondSession(browser, baseURL!);
  const teammateUser = await teammate.seed.user("teammate");

  // Owner creates the invite in the UI and copies the link.
  const ownerView = new WorkspacePage(page);
  await ownerView.goto(ws.id);
  const link = await ownerView.invite(teammateUser.email, "member");
  expect(link).toMatch(/\/invite\/[\w-]+$/);

  // Teammate opens the link and joins.
  await teammate.page.goto(link);
  await teammate.page.getByRole("button", { name: "Join workspace" }).click();
  await expect(teammate.page).toHaveURL(`/w/${ws.id}`);
  await expect(teammate.page.getByRole("heading", { name: /Invite team/ })).toContainText("(member)");

  // Owner sees the new member after a reload, and the link is now used up.
  await page.reload();
  await expect(ownerView.members.filter({ hasText: "teammate" })).toBeVisible();
  await teammate.page.goto(link);
  await teammate.page.getByRole("button", { name: "Join workspace" }).click();
  await expect(teammate.page.getByRole("alert")).toHaveText("Invite not found");
  await teammate.context.close();
});

test("an invite link sent to someone else does not work for me", async ({ seed, browser, baseURL }) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const invite = await seed.invite(ws.id, "intended@test.bugnest.dev", "member");

  const other = await openSecondSession(browser, baseURL!);
  await other.seed.user("other");
  await other.page.goto(`/invite/${invite.token}`);
  await other.page.getByRole("button", { name: "Join workspace" }).click();

  await expect(other.page.getByRole("alert")).toHaveText("Invite not found");
  await other.context.close();
});

test("two people change the same report: the second one is told and nothing is overwritten", async ({
  seed,
  page,
  browser,
  baseURL,
}) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  const member = await openSecondSession(browser, baseURL!);
  const memberUser = await member.seed.user("member");
  await member.seed.accept((await seed.invite(ws.id, memberUser.email, "member")).token);

  const ownerView = new ReportPage(page);
  const memberView = new ReportPage(member.page);
  await ownerView.goto(report.id);
  await memberView.goto(report.id);

  const saved = await ownerView.setStatus("fixed");
  expect(saved.status()).toBe(200);

  // The member still sees version 1 and tries another change.
  const refused = await memberView.setStatus("wont_fix");
  expect(refused.status()).toBe(409);
  await expect(memberView.conflictWarning).toBeVisible();

  await member.page.getByRole("button", { name: "Reload report" }).click();
  await expect(memberView.status).toHaveValue("fixed");
  await expect(memberView.conflictWarning).toHaveCount(0);
  await member.context.close();
});
