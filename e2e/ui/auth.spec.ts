import { expect, PASSWORD, test, uniqueEmail } from "./fixtures";

test("a new user signs up and lands on their workspaces @smoke", async ({ page, registerPage, workspacesPage }) => {
  await registerPage.goto();
  await registerPage.register("Ola", uniqueEmail("ola"), PASSWORD);

  await expect(workspacesPage.heading).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText("Ola");
  await expect(page.getByText("You are not in any workspace yet")).toBeVisible();
});

test("a wrong password shows an error and keeps the user on the login page", async ({ page, seed, loginPage }) => {
  const user = await seed.user("wrongpw");
  await page.context().clearCookies();

  await loginPage.goto();
  await loginPage.login(user.email, "not-my-password");

  await expect(loginPage.error).toHaveText("Wrong email or password");
  await expect(page).toHaveURL(/\/login/);
});

test("a protected page sends the user to login and back after logging in", async ({ page, seed, loginPage }) => {
  await seed.user("owner");
  const ws = await seed.workspace("Deep link team");
  const report = await seed.report(ws.id, { title: "Deep linked report" });
  const email = (await (await page.request.get("/api/me")).json()).email as string;
  await page.context().clearCookies();

  await page.goto(`/reports/${report.id}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await loginPage.login(email, PASSWORD);

  await expect(page).toHaveURL(`/reports/${report.id}`);
  await expect(page.getByRole("heading", { name: "Deep linked report" })).toBeVisible();
});

test("the login page ignores a 'next' link to another site", async ({ page, seed, loginPage }) => {
  const user = await seed.user("redirect");
  await page.context().clearCookies();

  await page.goto("/login?next=//evil.example.com");
  await loginPage.login(user.email, PASSWORD);

  await expect(page).toHaveURL("/");
});

test("logging out returns to the login page", async ({ page, seed }) => {
  await seed.user("bye");
  await page.goto("/");

  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/");

  await expect(page).toHaveURL(/\/login/);
});
