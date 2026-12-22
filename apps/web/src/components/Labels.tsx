import type { Priority, ReportStatus, Severity } from "@bugnest/shared";

export const STATUS_LABEL: Record<ReportStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  fixed: "Fixed",
  wont_fix: "Won't fix",
  closed: "Closed",
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  major: "Major",
  minor: "Minor",
  trivial: "Trivial",
};

export const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };

export function StatusBadge({ status }: { status: ReportStatus }) {
  return <span className={`badge status-${status}`}>{STATUS_LABEL[status]}</span>;
}
