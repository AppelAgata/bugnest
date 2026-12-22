import type { Locator, Page } from "@playwright/test";
import type { ReportInput, ReportStatus } from "@bugnest/shared";

export class WorkspacesPage {
  readonly heading: Locator;
  readonly list: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Your workspaces" });
    this.list = page.getByRole("list", { name: "Workspaces" });
  }

  async goto() {
    await this.page.goto("/");
  }

  async create(name: string) {
    await this.page.getByLabel("Workspace name").fill(name);
    await this.page.getByRole("button", { name: "Create workspace" }).click();
  }
}

export class WorkspacePage {
  readonly newReport: Locator;
  readonly reportRows: Locator;
  readonly statusFilter: Locator;
  readonly members: Locator;
  readonly inviteLink: Locator;

  constructor(private readonly page: Page) {
    this.newReport = page.getByRole("button", { name: "New report" });
    this.reportRows = page.getByRole("table").getByRole("row").filter({ has: page.getByRole("cell") });
    this.statusFilter = page.getByRole("region", { name: "Bug reports" }).getByLabel("Status");
    this.members = page.getByRole("list", { name: "Members" }).getByRole("listitem");
    this.inviteLink = page.getByLabel("Invite link");
  }

  async goto(workspaceId: string) {
    await this.page.goto(`/w/${workspaceId}`);
  }

  async createReport(input: ReportInput) {
    await this.newReport.click();
    await fillReportForm(this.page, input);
    await this.page.getByRole("button", { name: "Create report" }).click();
  }

  async filterByStatus(status: ReportStatus | "all") {
    await this.statusFilter.selectOption(status === "all" ? "" : status);
  }

  async invite(email: string, role: "member" | "viewer") {
    await this.page.getByLabel("Invite by email").fill(email);
    await this.page.getByRole("form", { name: "Invite" }).getByLabel("Role").selectOption(role);
    await this.page.getByRole("button", { name: "Create invite" }).click();
    return this.inviteLink.inputValue();
  }
}

export async function fillReportForm(page: Page, input: Partial<ReportInput>) {
  const form = page.getByRole("form", { name: "Bug report" });
  if (input.title !== undefined) await form.getByLabel("Title").fill(input.title);
  if (input.steps !== undefined) await form.getByLabel(/Steps to reproduce/).fill(input.steps.join("\n"));
  if (input.expected !== undefined) await form.getByLabel("Expected result").fill(input.expected);
  if (input.actual !== undefined) await form.getByLabel("Actual result").fill(input.actual);
  if (input.severity !== undefined) await form.getByLabel("Severity").selectOption(input.severity);
  if (input.priority !== undefined) await form.getByLabel("Priority").selectOption(input.priority);
  if (input.environment) await form.getByLabel("Environment").fill(input.environment);
}
