import { expect, openSecondSession, test } from "./fixtures";
import { ReportPage } from "./pages/ReportPage";

test("describe a bug, review the AI draft, edit it and save @smoke", async ({ page, seed, workspacePage }) => {
  await seed.user("tester");
  const ws = await seed.workspace();
  await workspacePage.goto(ws.id);

  await page.getByRole("button", { name: "Draft with AI" }).click();
  await page
    .getByLabel("Describe the bug in your own words")
    .fill("Changing the quantity to 0 in the cart makes the total negative. It should not allow 0.");
  await page.getByRole("button", { name: "Generate draft" }).click();

  // Review: the assistant asks instead of inventing the browser.
  const review = page.getByRole("region", { name: "Review AI draft" });
  await expect(review.getByRole("status")).toContainText("Draft written by AI");
  await expect(review.getByRole("list", { name: "Missing information" })).toContainText("Which browser or device");
  await expect(review.getByRole("list", { name: "Test cases" }).getByRole("listitem").filter({ has: page.getByRole("button") })).toHaveCount(3);

  // Edit before saving: answer the question and drop one test case.
  const form = review.getByRole("form", { name: "Bug report" });
  await form.getByLabel("Title").fill("Cart total turns negative when quantity is 0");
  await form.getByLabel("Environment").fill("Chrome 140, Windows 11");
  await review.getByRole("button", { name: /Remove test case Boundary values/ }).click();
  await expect(review.getByRole("heading", { name: "Suggested test cases (2)" })).toBeVisible();
  await form.getByRole("button", { name: "Create report" }).click();

  const reportPage = new ReportPage(page);
  await expect(reportPage.title).toHaveText("Cart total turns negative when quantity is 0");
  await expect(page.getByText("AI draft", { exact: true })).toBeVisible();
  await expect(reportPage.detail("Environment")).toHaveText("Chrome 140, Windows 11");
  const testCases = page.getByRole("region", { name: "Test cases" }).getByRole("list", { name: "Test cases" });
  await expect(testCases.locator(":scope > li")).toHaveCount(2);
});

test("when the AI fails, the user sees why and keeps what they typed", async ({ page, seed, workspacePage }) => {
  await seed.user("tester");
  const ws = await seed.workspace();
  await workspacePage.goto(ws.id);
  await page.getByRole("button", { name: "Draft with AI" }).click();

  const text = "Search crashes on long queries [fake:error]";
  await page.getByLabel("Describe the bug in your own words").fill(text);
  await page.getByRole("button", { name: "Generate draft" }).click();

  await expect(page.getByRole("alert")).toHaveText("The AI assistant is not available right now. Try again later.");
  await expect(page.getByLabel("Describe the bug in your own words")).toHaveValue(text);
  await expect(page.getByRole("button", { name: "Generate draft" })).toBeEnabled();
});

test("text from the description that looks like HTML is shown as text", async ({ page, seed, workspacePage }) => {
  await seed.user("tester");
  const ws = await seed.workspace();
  let dialog = false;
  page.on("dialog", (d) => {
    dialog = true;
    void d.dismiss();
  });
  await workspacePage.goto(ws.id);
  await page.getByRole("button", { name: "Draft with AI" }).click();
  await page.getByLabel("Describe the bug in your own words").fill("<img src=x onerror=alert(1)> breaks the profile page.");
  await page.getByRole("button", { name: "Generate draft" }).click();

  await expect(page.getByRole("form", { name: "Bug report" }).getByLabel("Title")).toHaveValue(/<img src=x/);
  expect(dialog).toBe(false);
});

test("a viewer does not get the AI assistant", async ({ seed, browser, baseURL }) => {
  await seed.user("owner");
  const ws = await seed.workspace();
  const viewer = await openSecondSession(browser, baseURL!);
  const v = await viewer.seed.user("viewer");
  await viewer.seed.accept((await seed.invite(ws.id, v.email, "viewer")).token);

  await viewer.page.goto(`/w/${ws.id}`);
  await expect(viewer.page.getByRole("heading", { name: /QA team/ })).toBeVisible();
  await expect(viewer.page.getByRole("button", { name: "Draft with AI" })).toHaveCount(0);
  await viewer.context.close();
});
