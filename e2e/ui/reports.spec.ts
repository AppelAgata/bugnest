import { expect, sampleReport, test } from "./fixtures";

test("create a workspace and a report through the UI @smoke", async ({
  page,
  seed,
  workspacesPage,
  workspacePage,
  reportPage,
}) => {
  await seed.user("creator");
  await workspacesPage.goto();
  await workspacesPage.create("Mobile team");
  await expect(page.getByRole("heading", { name: /Mobile team/ })).toBeVisible();

  const input = sampleReport({ title: "App crashes on rotate", severity: "critical", priority: "high" });
  await workspacePage.createReport(input);

  await expect(reportPage.title).toHaveText("App crashes on rotate");
  await expect(reportPage.steps).toHaveText(input.steps);
  await expect(reportPage.detail("Severity")).toHaveText("Critical");
  await expect(reportPage.detail("Environment")).toHaveText("Firefox 150");
  await expect(reportPage.status).toHaveValue("open");
});

test("the report list can be filtered by status", async ({ page, seed, workspacePage }) => {
  await seed.user("filter");
  const ws = await seed.workspace();
  await seed.report(ws.id, { title: "Still open" });
  const fixed = await seed.report(ws.id, { title: "Already fixed" });
  await workspacePage.goto(ws.id);
  await expect(workspacePage.reportRows).toHaveCount(2);

  // Change status on the report page, then filter on the list.
  await workspacePage.reportRows.getByRole("link", { name: fixed.title }).click();
  await page.getByRole("combobox", { name: "Status" }).selectOption("fixed");
  await expect(page.locator(".badge").first()).toHaveText("Fixed");
  await workspacePage.goto(ws.id);
  await workspacePage.filterByStatus("fixed");

  await expect(workspacePage.reportRows).toHaveCount(1);
  await expect(workspacePage.reportRows).toContainText("Already fixed");
});

test("change status, assign, edit and comment on a report", async ({ seed, reportPage, page }) => {
  const me = await seed.user("worker");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  await reportPage.goto(report.id);

  await reportPage.setStatus("in_progress");
  await expect(page.locator(".badge").first()).toHaveText("In progress");

  await reportPage.assignee.selectOption(me.id);
  await expect(reportPage.detail("Assignee")).toHaveText("worker");

  await reportPage.editButton.click();
  await page.getByRole("form", { name: "Bug report" }).getByLabel("Title").fill("Cart badge is stale");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(reportPage.title).toHaveText("Cart badge is stale");

  await reportPage.comment("Reproduced on Chrome too.");
  await expect(reportPage.comments).toHaveCount(1);
  await expect(reportPage.comments.first()).toContainText("worker");
  await expect(reportPage.comments.first()).toContainText("Reproduced on Chrome too.");
  await expect(reportPage.commentBox).toHaveValue("");

  // Everything above survives a reload, so it was saved on the server.
  await page.reload();
  await expect(reportPage.status).toHaveValue("in_progress");
  await expect(reportPage.comments).toHaveCount(1);
});

test("a comment with HTML is shown as text, not run", async ({ seed, reportPage, page }) => {
  await seed.user("xss");
  const ws = await seed.workspace();
  const report = await seed.report(ws.id);
  let dialog = false;
  page.on("dialog", (d) => {
    dialog = true;
    void d.dismiss();
  });

  await reportPage.goto(report.id);
  await reportPage.comment("<img src=x onerror=alert(1)>");

  await expect(reportPage.comments.first()).toContainText("<img src=x onerror=alert(1)>");
  expect(dialog).toBe(false);
});

test("the owner deletes a report after confirming", async ({ seed, reportPage, page }) => {
  await seed.user("owner");
  const ws = await seed.workspace("Cleanup team");
  const report = await seed.report(ws.id, { title: "Duplicate report" });
  await reportPage.goto(report.id);

  page.once("dialog", (d) => d.accept());
  await reportPage.deleteButton.click();

  await expect(page).toHaveURL(`/w/${ws.id}`);
  await expect(page.getByText("No reports yet.")).toBeVisible();
});
