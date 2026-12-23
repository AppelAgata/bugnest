import type {
  Comment,
  Member,
  Report,
  Role,
  ShareLink,
  SharedComment,
  SharedReport,
  TestCase,
  User,
  Workspace,
} from "@bugnest/shared";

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
  aiDraftId: string | null;
  testCases: TestCaseRow[];
};

type TestCaseRow = {
  id: string;
  title: string;
  preconditions: string | null;
  steps: string;
  expected: string;
  type: string;
};

const toTestCase = (t: TestCaseRow): TestCase => ({
  id: t.id,
  title: t.title,
  preconditions: t.preconditions,
  steps: JSON.parse(t.steps) as string[],
  expected: t.expected,
  type: t.type as TestCase["type"],
});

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
  testCases: r.testCases.map(toTestCase),
  fromAiDraft: r.aiDraftId !== null,
  version: r.version,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

/** Prisma `select` that loads everything `toReport` needs. */
export const reportInclude = {
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  testCases: { orderBy: { position: "asc" } },
} as const;

type CommentRow = {
  id: string;
  reportId: string;
  body: string;
  guestName: string | null;
  createdAt: Date;
  author: UserRefRow | null;
};

export const toComment = (c: CommentRow): Comment => ({
  id: c.id,
  reportId: c.reportId,
  author: c.author ? ref(c.author) : null,
  guestName: c.guestName,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
});

export const toSharedReport = (r: ReportRow): SharedReport => {
  const full = toReport(r);
  return {
    title: full.title,
    steps: full.steps,
    expected: full.expected,
    actual: full.actual,
    severity: full.severity,
    priority: full.priority,
    environment: full.environment,
    status: full.status,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
  };
};

export const toSharedComment = (c: CommentRow): SharedComment => ({
  id: c.id,
  authorName: c.author?.name ?? c.guestName ?? "Deleted user",
  isGuest: !c.author && !!c.guestName,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
});

type ShareLinkRow = {
  id: string;
  reportId: string;
  permission: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  createdBy: UserRefRow;
};

export const shareLinkState = (l: { expiresAt: Date; revokedAt: Date | null }, now = Date.now()) =>
  l.revokedAt ? "revoked" : l.expiresAt.getTime() <= now ? "expired" : "active";

export const toShareLink = (l: ShareLinkRow): ShareLink => ({
  id: l.id,
  reportId: l.reportId,
  permission: l.permission as ShareLink["permission"],
  state: shareLinkState(l),
  expiresAt: l.expiresAt.toISOString(),
  revokedAt: l.revokedAt?.toISOString() ?? null,
  createdBy: ref(l.createdBy),
  createdAt: l.createdAt.toISOString(),
});
