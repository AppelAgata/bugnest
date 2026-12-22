import type { Locator, Page } from "@playwright/test";
import type { ReportStatus } from "@bugnest/shared";

export class ReportPage {
  readonly title: Locator;
  readonly steps: Locator;
  readonly status: Locator;
  readonly assignee: Locator;
  readonly comments: Locator;
  readonly commentBox: Locator;
  readonly conflictWarning: Locator;
  readonly editButton: Locator;
  readonly deleteButton: Locator;

  constructor(private readonly page: Page) {
    this.title = page.getByRole("heading", { level: 1 });
    this.steps = page.getByRole("list", { name: "Steps to reproduce" }).getByRole("listitem");
    this.status = page.getByRole("combobox", { name: "Status" });
    this.assignee = page.getByRole("combobox", { name: "Assignee" });
    this.comments = page.getByRole("list", { name: "Comments" }).getByRole("listitem");
    this.commentBox = page.getByLabel("Add a comment");
    this.conflictWarning = page.getByRole("alert").filter({ hasText: "Someone else changed this report" });
    this.editButton = page.getByRole("button", { name: "Edit report" });
    this.deleteButton = page.getByRole("button", { name: "Delete report" });
  }

  async goto(reportId: string) {
    await this.page.goto(`/reports/${reportId}`);
  }

  /** The value shown in the details list next to a label, e.g. "Severity". */
  detail(label: string): Locator {
    return this.page.locator("dt", { hasText: label }).locator("+ dd");
  }

  async setStatus(status: ReportStatus) {
    await this.status.selectOption(status);
  }

  async comment(text: string) {
    await this.commentBox.fill(text);
    await this.page.getByRole("button", { name: "Post comment" }).click();
  }
}
