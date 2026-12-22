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
  author: UserRef.nullable(),
  body: z.string(),
  createdAt: IsoDate,
});
export type Comment = z.infer<typeof Comment>;

export const CommentInput = z.object({
  body: z.string().trim().min(1).max(5000),
});
export type CommentInput = z.infer<typeof CommentInput>;
