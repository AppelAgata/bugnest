import {
  AiDraft,
  AiStatus,
  ApiError,
  Comment,
  CreatedInvite,
  CreatedShareLink,
  ShareLink,
  SharedComment,
  SharedView,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  HealthResponse,
  Member,
  Report,
  User,
  Workspace,
  type AiDraftInput,
  type CommentInput,
  type GuestCommentInput,
  type ShareLinkInput,
  type InviteInput,
  type LoginInput,
  type RegisterInput,
  type ReportInput,
  type ReportStatus,
  type ReportUpdate,
  type Role,
} from "@bugnest/shared";
import { z, type ZodType } from "zod";

/** An API error with the parsed `{ error: { code, message } }` body. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, schema: ZodType<T> | null, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== "GET") headers[CSRF_HEADER] = CSRF_HEADER_VALUE;
  if (body !== undefined) headers["content-type"] = "application/json";

  const res = await fetch(url, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    const parsed = ApiError.safeParse(await res.json().catch(() => null));
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiRequestError(res.status, code, message, details);
    }
    throw new ApiRequestError(res.status, "unknown", `Request failed (${res.status})`);
  }
  if (schema === null) return undefined as T;
  // Responses are validated with the same schemas the API uses.
  return schema.parse(await res.json());
}

export const api = {
  health: () => request("GET", "/api/health", HealthResponse),

  me: () => request("GET", "/api/me", User),
  register: (input: RegisterInput) => request("POST", "/api/auth/register", User, input),
  login: (input: LoginInput) => request("POST", "/api/auth/login", User, input),
  logout: () => request("POST", "/api/auth/logout", null),

  workspaces: () => request("GET", "/api/workspaces", z.array(Workspace)),
  workspace: (id: string) => request("GET", `/api/workspaces/${id}`, Workspace),
  createWorkspace: (name: string) => request("POST", "/api/workspaces", Workspace, { name }),

  members: (workspaceId: string) => request("GET", `/api/workspaces/${workspaceId}/members`, z.array(Member)),
  changeRole: (workspaceId: string, userId: string, role: Role) =>
    request("PATCH", `/api/workspaces/${workspaceId}/members/${userId}`, Member, { role }),
  removeMember: (workspaceId: string, userId: string) =>
    request("DELETE", `/api/workspaces/${workspaceId}/members/${userId}`, null),
  invite: (workspaceId: string, input: InviteInput) =>
    request("POST", `/api/workspaces/${workspaceId}/invites`, CreatedInvite, input),
  acceptInvite: (token: string) => request("POST", `/api/invites/${encodeURIComponent(token)}/accept`, Workspace),

  reports: (workspaceId: string, status?: ReportStatus) =>
    request(
      "GET",
      `/api/workspaces/${workspaceId}/reports${status ? `?status=${status}` : ""}`,
      z.array(Report),
    ),
  report: (id: string) => request("GET", `/api/reports/${id}`, Report),
  createReport: (workspaceId: string, input: ReportInput) =>
    request("POST", `/api/workspaces/${workspaceId}/reports`, Report, input),
  updateReport: (id: string, update: ReportUpdate) => request("PATCH", `/api/reports/${id}`, Report, update),
  deleteReport: (id: string) => request("DELETE", `/api/reports/${id}`, null),

  comments: (reportId: string) => request("GET", `/api/reports/${reportId}/comments`, z.array(Comment)),
  addComment: (reportId: string, input: CommentInput) =>
    request("POST", `/api/reports/${reportId}/comments`, Comment, input),

  aiStatus: () => request("GET", "/api/ai/status", AiStatus),
  createAiDraft: (workspaceId: string, input: AiDraftInput) =>
    request("POST", `/api/workspaces/${workspaceId}/ai/drafts`, AiDraft, input),

  shareLinks: (reportId: string) => request("GET", `/api/reports/${reportId}/share-links`, z.array(ShareLink)),
  createShareLink: (reportId: string, input: ShareLinkInput) =>
    request("POST", `/api/reports/${reportId}/share-links`, CreatedShareLink, input),
  revokeShareLink: (reportId: string, linkId: string) =>
    request("DELETE", `/api/reports/${reportId}/share-links/${linkId}`, null),
  shared: (token: string) => request("GET", `/api/shared/${encodeURIComponent(token)}`, SharedView),
  addGuestComment: (token: string, input: GuestCommentInput) =>
    request("POST", `/api/shared/${encodeURIComponent(token)}/comments`, SharedComment, input),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) return err.message;
  return "Something went wrong. Check your connection and try again.";
}
