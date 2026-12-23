import { z } from "zod";

// ---------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------

/** Response of GET /api/health. */
export const HealthResponse = z.object({
  status: z.literal("ok"),
  database: z.enum(["ok", "error"]),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ErrorCode = z.enum([
  "validation_error",
  "unauthorized",
  "invalid_credentials",
  "too_many_attempts",
  "forbidden",
  "csrf_header_missing",
  "not_found",
  "conflict",
  "email_taken",
  "version_conflict",
  "last_owner",
  "rate_limited",
  "ai_unavailable",
  "ai_timeout",
  "ai_refused",
  "ai_invalid_output",
  "internal_error",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** One error shape for every API error. */
export const ApiError = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;

/** Header every state-changing request must send (CSRF protection). */
export const CSRF_HEADER = "x-requested-with";
export const CSRF_HEADER_VALUE = "bugnest";

const Id = z.string().min(1);
const IsoDate = z.iso.datetime();

// ---------------------------------------------------------------------------
// Users and auth
// ---------------------------------------------------------------------------

export const User = z.object({
  id: Id,
  email: z.email(),
  name: z.string(),
  createdAt: IsoDate,
});
export type User = z.infer<typeof User>;

export const RegisterInput = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(80),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email: z.email(),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof LoginInput>;

// ---------------------------------------------------------------------------
// Workspaces, members, invites
// ---------------------------------------------------------------------------

export const Role = z.enum(["owner", "member", "viewer"]);
export type Role = z.infer<typeof Role>;

/** Roles an invite can grant. Ownership is given by changing a member's role. */
export const InviteRole = z.enum(["member", "viewer"]);
export type InviteRole = z.infer<typeof InviteRole>;

export const Workspace = z.object({
  id: Id,
  name: z.string(),
  role: Role,
  createdAt: IsoDate,
});
export type Workspace = z.infer<typeof Workspace>;

export const WorkspaceInput = z.object({
  name: z.string().trim().min(1).max(80),
});
export type WorkspaceInput = z.infer<typeof WorkspaceInput>;

export const Member = z.object({
  userId: Id,
  email: z.email(),
  name: z.string(),
  role: Role,
  joinedAt: IsoDate,
});
export type Member = z.infer<typeof Member>;

export const MemberRoleInput = z.object({ role: Role });
export type MemberRoleInput = z.infer<typeof MemberRoleInput>;

export const InviteInput = z.object({
  email: z.email(),
  role: InviteRole,
});
export type InviteInput = z.infer<typeof InviteInput>;

/** The token is returned only once, when the invite is created. */
export const CreatedInvite = z.object({
  id: Id,
  email: z.email(),
  role: InviteRole,
  token: z.string(),
  expiresAt: IsoDate,
});
export type CreatedInvite = z.infer<typeof CreatedInvite>;

// ---------------------------------------------------------------------------
// Reports and comments
// ---------------------------------------------------------------------------

export const Severity = z.enum(["critical", "major", "minor", "trivial"]);
export type Severity = z.infer<typeof Severity>;

export const Priority = z.enum(["high", "medium", "low"]);
export type Priority = z.infer<typeof Priority>;

export const ReportStatus = z.enum(["open", "in_progress", "fixed", "wont_fix", "closed"]);
export type ReportStatus = z.infer<typeof ReportStatus>;

export const TestCaseType = z.enum(["positive", "negative", "edge"]);
export type TestCaseType = z.infer<typeof TestCaseType>;

export const TestCaseInput = z.object({
  title: z.string().trim().min(3).max(200),
  preconditions: z.string().trim().max(500).nullable(),
  steps: z.array(z.string().trim().min(1).max(500)).min(1).max(20),
  expected: z.string().trim().min(1).max(1000),
  type: TestCaseType,
});
export type TestCaseInput = z.infer<typeof TestCaseInput>;

export const TestCase = TestCaseInput.extend({ id: z.string().min(1) });
export type TestCase = z.infer<typeof TestCase>;

const ReportFields = {
  title: z.string().trim().min(3).max(200),
  steps: z.array(z.string().trim().min(1).max(500)).min(1).max(30),
  expected: z.string().trim().min(1).max(2000),
  actual: z.string().trim().min(1).max(2000),
  severity: Severity,
  priority: Priority,
  environment: z.string().trim().max(200).nullable(),
};

export const ReportInput = z.object({
  ...ReportFields,
  environment: ReportFields.environment.optional(),
  testCases: z.array(TestCaseInput).max(20).optional(),
  /** Set when the report was created from an AI draft. */
  aiDraftId: z.string().min(1).optional(),
});
export type ReportInput = z.infer<typeof ReportInput>;

/** Partial update. `version` must match the stored version, otherwise 409. */
export const ReportUpdate = z
  .object({
    ...ReportFields,
    status: ReportStatus,
    assigneeId: Id.nullable(),
  })
  .partial()
  .extend({ version: z.number().int().positive() });
export type ReportUpdate = z.infer<typeof ReportUpdate>;

export const UserRef = z.object({ id: Id, name: z.string() });

export const Report = z.object({
  id: Id,
  workspaceId: Id,
  ...ReportFields,
  status: ReportStatus,
  assignee: UserRef.nullable(),
  createdBy: UserRef,
  testCases: z.array(TestCase),
  /** True when the report started as an AI draft. */
  fromAiDraft: z.boolean(),
  version: z.number().int(),
  createdAt: IsoDate,
  updatedAt: IsoDate,
});
export type Report = z.infer<typeof Report>;

export const ReportListQuery = z.object({
  status: ReportStatus.optional(),
});

export const Comment = z.object({
  id: Id,
  reportId: Id,
  /** Null for guest comments and for deleted users. */
  author: UserRef.nullable(),
  /** Set when the comment was written through a share link. */
  guestName: z.string().nullable(),
  body: z.string(),
  createdAt: IsoDate,
});
export type Comment = z.infer<typeof Comment>;

export const CommentInput = z.object({
  body: z.string().trim().min(1).max(5000),
});
export type CommentInput = z.infer<typeof CommentInput>;

// ---------------------------------------------------------------------------
// Share links
// ---------------------------------------------------------------------------

export const SharePermission = z.enum(["view", "comment"]);
export type SharePermission = z.infer<typeof SharePermission>;

export const ShareExpiry = z.enum(["1h", "1d", "7d"]);
export type ShareExpiry = z.infer<typeof ShareExpiry>;

export const SHARE_EXPIRY_MS: Record<ShareExpiry, number> = {
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

export const ShareLinkInput = z.object({
  permission: SharePermission,
  expiresIn: ShareExpiry,
});
export type ShareLinkInput = z.infer<typeof ShareLinkInput>;

export const ShareLinkState = z.enum(["active", "expired", "revoked"]);
export type ShareLinkState = z.infer<typeof ShareLinkState>;

/** A share link as members see it. The token is never listed. */
export const ShareLink = z.object({
  id: Id,
  reportId: Id,
  permission: SharePermission,
  state: ShareLinkState,
  expiresAt: IsoDate,
  revokedAt: IsoDate.nullable(),
  createdBy: UserRef,
  createdAt: IsoDate,
});
export type ShareLink = z.infer<typeof ShareLink>;

/** Returned once, when the link is created. */
export const CreatedShareLink = ShareLink.extend({ token: z.string() });
export type CreatedShareLink = z.infer<typeof CreatedShareLink>;

/** What a guest sees: the report without ids of people or the workspace. */
export const SharedReport = z.object({
  title: z.string(),
  steps: z.array(z.string()),
  expected: z.string(),
  actual: z.string(),
  severity: Severity,
  priority: Priority,
  environment: z.string().nullable(),
  status: ReportStatus,
  createdAt: IsoDate,
  updatedAt: IsoDate,
});
export type SharedReport = z.infer<typeof SharedReport>;

export const SharedComment = z.object({
  id: Id,
  authorName: z.string(),
  isGuest: z.boolean(),
  body: z.string(),
  createdAt: IsoDate,
});
export type SharedComment = z.infer<typeof SharedComment>;

export const SharedView = z.object({
  permission: SharePermission,
  expiresAt: IsoDate,
  report: SharedReport,
  comments: z.array(SharedComment),
});
export type SharedView = z.infer<typeof SharedView>;

export const GuestCommentInput = z.object({
  guestName: z.string().trim().min(1).max(60),
  body: z.string().trim().min(1).max(2000),
});
export type GuestCommentInput = z.infer<typeof GuestCommentInput>;

// ---------------------------------------------------------------------------
// Live updates (Server-Sent Events)
// ---------------------------------------------------------------------------

/** Events on GET /api/reports/:id/events (members). */
export const ReportStreamEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("report.updated"), report: Report }),
  z.object({ type: z.literal("comment.created"), comment: Comment }),
  z.object({ type: z.literal("report.deleted") }),
  /** Sent before the stream closes when the user is no longer allowed to see the report. */
  z.object({ type: z.literal("access.lost") }),
]);
export type ReportStreamEvent = z.infer<typeof ReportStreamEvent>;

/** Events on GET /api/shared/:token/events (guests). */
export const SharedStreamEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("report.updated"), report: SharedReport }),
  z.object({ type: z.literal("comment.created"), comment: SharedComment }),
  /** Sent before the stream closes when the link is revoked, expires or the report is deleted. */
  z.object({ type: z.literal("link.closed") }),
]);
export type SharedStreamEvent = z.infer<typeof SharedStreamEvent>;

// ---------------------------------------------------------------------------
// AI assistant
// ---------------------------------------------------------------------------

export const AiDraftInput = z.object({
  description: z.string().trim().min(10).max(4000),
  appName: z.string().trim().max(100).optional(),
  environment: z.string().trim().max(200).optional(),
});
export type AiDraftInput = z.infer<typeof AiDraftInput>;

/**
 * What the assistant must return. The API checks every answer against this schema;
 * an answer that does not match is rejected, never shown.
 */
export const AiDraftOutput = z.object({
  report: z.object({
    title: ReportFields.title,
    steps: ReportFields.steps,
    expected: ReportFields.expected,
    actual: ReportFields.actual,
    severity: Severity,
    priority: Priority,
    environment: ReportFields.environment,
  }),
  testCases: z.array(TestCaseInput).min(3).max(8),
  /** Questions for the tester instead of invented details. */
  missingInfo: z.array(z.string().trim().min(1).max(300)).max(10),
  confidence: z.enum(["low", "medium", "high"]),
});
export type AiDraftOutput = z.infer<typeof AiDraftOutput>;

export const AiProvider = z.enum(["fake", "anthropic"]);
export type AiProvider = z.infer<typeof AiProvider>;

export const AiDraft = z.object({
  id: z.string().min(1),
  output: AiDraftOutput,
  provider: AiProvider,
  model: z.string(),
  createdAt: IsoDate,
});
export type AiDraft = z.infer<typeof AiDraft>;

export const AiStatus = z.object({ provider: AiProvider, model: z.string() });
export type AiStatus = z.infer<typeof AiStatus>;
