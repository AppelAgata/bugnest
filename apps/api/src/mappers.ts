import type { Comment, Member, Report, Role, User, Workspace } from "@bugnest/shared";

type UserRow = { id: string; email: string; name: string; createdAt: Date };
type UserRefRow = { id: string; name: string };

export const toUser = (u: UserRow): User => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt.toISOString(),
});

export const toWorkspace = (w: { id: string; name: string; createdAt: Date }, role: string): Workspace => ({
  id: w.id,
  name: w.name,
  role: role as Role,
  createdAt: w.createdAt.toISOString(),
});

export const toMember = (m: { role: string; createdAt: Date; user: UserRow }): Member => ({
  userId: m.user.id,
  email: m.user.email,
  name: m.user.name,
  role: m.role as Role,
  joinedAt: m.createdAt.toISOString(),
});

const ref = (u: UserRefRow) => ({ id: u.id, name: u.name });

export type ReportRow = {
  id: string;
  workspaceId: string;
  title: string;
  steps: string;
  expected: string;
  actual: string;
  severity: string;
  priority: string;
  environment: string | null;
  status: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  assignee: UserRefRow | null;
  createdBy: UserRefRow;
};

export const toReport = (r: ReportRow): Report => ({
  id: r.id,
  workspaceId: r.workspaceId,
  title: r.title,
  steps: JSON.parse(r.steps) as string[],
  expected: r.expected,
  actual: r.actual,
  severity: r.severity as Report["severity"],
  priority: r.priority as Report["priority"],
  environment: r.environment,
  status: r.status as Report["status"],
  assignee: r.assignee ? ref(r.assignee) : null,
  createdBy: ref(r.createdBy),
  version: r.version,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

/** Prisma `select` that loads everything `toReport` needs. */
export const reportInclude = {
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} as const;

export const toComment = (c: {
  id: string;
  reportId: string;
  body: string;
  createdAt: Date;
  author: UserRefRow | null;
}): Comment => ({
  id: c.id,
  reportId: c.reportId,
  author: c.author ? ref(c.author) : null,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
});
