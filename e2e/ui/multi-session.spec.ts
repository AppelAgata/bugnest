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

test("an edit form opened before someone else's change cannot overwrite it", async ({
  seed,
  page,
  browser,
  baseURL,
}) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id, { title: "Original title" });
  const member = await openSecondSession(browser, baseURL!);
  const memberUser = await member.seed.user("member");
  await member.seed.accept((await seed.invite(ws.id, memberUser.email, "member")).token);

  const ownerView = new ReportPage(page);
  const memberView = new ReportPage(member.page);
  await ownerView.goto(report.id);
  await memberView.goto(report.id);
  await expect(memberView.liveStatus).toHaveText("Live");

  // The member opens the edit form, then the owner renames the report.
  await memberView.editButton.click();
  await ownerView.editButton.click();
  await page.getByRole("form", { name: "Bug report" }).getByLabel("Title").fill("Owner's title");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(ownerView.title).toHaveText("Owner's title");

  // The member saves the old form: refused, with a warning.
  const form = member.page.getByRole("form", { name: "Bug report" });
  await form.getByLabel("Actual result").fill("Member's change");
  const saved = member.page.waitForResponse((r) => r.request().method() === "PATCH");
  await member.page.getByRole("button", { name: "Save changes" }).click();
  expect((await saved).status()).toBe(409);
  await expect(memberView.conflictWarning).toBeVisible();

  await member.page.getByRole("button", { name: "Reload report" }).click();
  await expect(memberView.title).toHaveText("Owner's title");
  await member.context.close();
});
