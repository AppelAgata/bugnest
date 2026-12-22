import type { Role } from "@bugnest/shared";
import type { Db } from "./db.js";
import { forbidden, notFound } from "./errors.js";

const RANK: Record<Role, number> = { viewer: 1, member: 2, owner: 3 };

export function hasRole(actual: Role, required: Role): boolean {
  return RANK[actual] >= RANK[required];
}

/**
 * Returns the user's role in the workspace.
 * Not a member: 404, so the API does not reveal which workspaces exist.
 * Member with a lower role: 403, because the member already knows the workspace exists.
 */
export async function requireRole(
  db: Db,
  userId: string,
  workspaceId: string,
  required: Role,
): Promise<Role> {
  const membership = await db.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (!membership) throw notFound("Workspace");
  const role = membership.role as Role;
  if (!hasRole(role, required)) throw forbidden();
  return role;
}

/** Loads a report and checks the user's role in its workspace. Same 404/403 rule. */
export async function requireReportRole(db: Db, userId: string, reportId: string, required: Role) {
  const report = await db.report.findUnique({ where: { id: reportId } });
  if (!report) throw notFound("Report");
  const membership = await db.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId: report.workspaceId } },
  });
  if (!membership) throw notFound("Report");
  const role = membership.role as Role;
  if (!hasRole(role, required)) throw forbidden();
  return { report, role };
}
