import { expect, openSecondSession, test } from "./fixtures";

test.describe("what each role sees", () => {
  test("a viewer can read but gets no editing controls", async ({ seed, browser, baseURL }) => {
    await seed.user("owner");
    const ws = await seed.workspace("Read-only team");
    const report = await seed.report(ws.id, { title: "Viewer can read this" });

    const viewer = await openSecondSession(browser, baseURL!);
    const viewerUser = await viewer.seed.user("viewer");
    await viewer.seed.accept((await seed.invite(ws.id, viewerUser.email, "viewer")).token);

    await viewer.page.goto(`/w/${ws.id}`);
    await expect(viewer.page.getByRole("link", { name: "Viewer can read this" })).toBeVisible();
    await expect(viewer.page.getByRole("button", { name: "New report" })).toHaveCount(0);
    await expect(viewer.page.getByRole("form", { name: "Invite" })).toHaveCount(0);

    await viewer.page.goto(`/reports/${report.id}`);
    await expect(viewer.page.getByRole("heading", { name: "Viewer can read this" })).toBeVisible();
    await expect(viewer.page.getByRole("combobox", { name: "Status" })).toHaveCount(0);
    await expect(viewer.page.getByLabel("Add a comment")).toHaveCount(0);
    await viewer.context.close();
  });

  test("a member can edit but cannot invite, manage roles or delete", async ({ seed, browser, baseURL }) => {
    await seed.user("owner");
    const ws = await seed.workspace("Member team");
    const report = await seed.report(ws.id);

    const member = await openSecondSession(browser, baseURL!);
    const memberUser = await member.seed.user("member");
    await member.seed.accept((await seed.invite(ws.id, memberUser.email, "member")).token);

    await member.page.goto(`/w/${ws.id}`);
    await expect(member.page.getByRole("button", { name: "New report" })).toBeVisible();
    await expect(member.page.getByRole("form", { name: "Invite" })).toHaveCount(0);
    await expect(member.page.getByRole("combobox", { name: /Role of/ })).toHaveCount(0);

    await member.page.goto(`/reports/${report.id}`);
    await expect(member.page.getByRole("combobox", { name: "Status" })).toBeVisible();
    await expect(member.page.getByRole("button", { name: "Delete report" })).toHaveCount(0);
    await member.context.close();
  });

  test("someone outside the workspace gets an error, not the data", async ({ seed, browser, baseURL }) => {
    await seed.user("owner");
    const ws = await seed.workspace("Private team");
    const report = await seed.report(ws.id, { title: "Secret report" });

    const outsider = await openSecondSession(browser, baseURL!);
    await outsider.seed.user("outsider");
    await outsider.page.goto(`/reports/${report.id}`);

    await expect(outsider.page.getByRole("alert")).toHaveText("Report not found");
    await expect(outsider.page.getByText("Secret report")).toHaveCount(0);
    await outsider.context.close();
  });
});
