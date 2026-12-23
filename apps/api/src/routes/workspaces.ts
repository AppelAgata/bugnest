import {
  ApiError,
  CreatedInvite,
  InviteInput,
  Member,
  MemberRoleInput,
  Workspace,
  WorkspaceInput,
} from "@bugnest/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireUser } from "../auth.js";
import type { Db } from "../db.js";
import type { EventBus } from "../events.js";
import { HttpError, forbidden, notFound } from "../errors.js";
import { toMember, toWorkspace } from "../mappers.js";
import { requireRole } from "../permissions.js";
import { hashToken, randomToken } from "../security/tokens.js";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WorkspaceParams = z.object({ workspaceId: z.string() });
const MemberParams = WorkspaceParams.extend({ userId: z.string() });
const errors = { 400: ApiError, 401: ApiError, 403: ApiError, 404: ApiError, 409: ApiError };

export const workspaceRoutes: FastifyPluginAsyncZod<{ db: Db; bus: EventBus }> = async (app, { db, bus }) => {
  app.post(
    "/workspaces",
    { schema: { tags: ["workspaces"], body: WorkspaceInput, response: { 201: Workspace, ...errors } } },
    async (request, reply) => {
      const user = requireUser(request);
      const workspace = await db.workspace.create({
        data: { name: request.body.name, memberships: { create: { userId: user.id, role: "owner" } } },
      });
      return reply.code(201).send(toWorkspace(workspace, "owner"));
    },
  );

  app.get(
    "/workspaces",
    { schema: { tags: ["workspaces"], response: { 200: z.array(Workspace), ...errors } } },
    async (request) => {
      const user = requireUser(request);
      const memberships = await db.membership.findMany({
        where: { userId: user.id },
        include: { workspace: true },
        orderBy: { createdAt: "asc" },
      });
      return memberships.map((m) => toWorkspace(m.workspace, m.role));
    },
  );

  app.get(
    "/workspaces/:workspaceId",
    { schema: { tags: ["workspaces"], params: WorkspaceParams, response: { 200: Workspace, ...errors } } },
    async (request) => {
      const user = requireUser(request);
      const role = await requireRole(db, user.id, request.params.workspaceId, "viewer");
      const workspace = await db.workspace.findUniqueOrThrow({ where: { id: request.params.workspaceId } });
      return toWorkspace(workspace, role);
    },
  );

  app.get(
    "/workspaces/:workspaceId/members",
    { schema: { tags: ["members"], params: WorkspaceParams, response: { 200: z.array(Member), ...errors } } },
    async (request) => {
      const user = requireUser(request);
      await requireRole(db, user.id, request.params.workspaceId, "viewer");
      const members = await db.membership.findMany({
        where: { workspaceId: request.params.workspaceId },
        include: { user: true },
        orderBy: { createdAt: "asc" },
      });
      return members.map(toMember);
    },
  );

  /** Fails with 409 when the change would leave the workspace without an owner. */
  async function assertNotLastOwner(workspaceId: string, userId: string) {
    const target = await db.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
    if (target?.role !== "owner") return;
    const owners = await db.membership.count({ where: { workspaceId, role: "owner" } });
    if (owners <= 1) throw new HttpError(409, "last_owner", "A workspace must keep at least one owner");
  }

  app.patch(
    "/workspaces/:workspaceId/members/:userId",
    {
      schema: { tags: ["members"], params: MemberParams, body: MemberRoleInput, response: { 200: Member, ...errors } },
    },
    async (request) => {
      const user = requireUser(request);
      const { workspaceId, userId } = request.params;
      await requireRole(db, user.id, workspaceId, "owner");
      const target = await db.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
      if (!target) throw notFound("Member");
      if (request.body.role !== "owner") await assertNotLastOwner(workspaceId, userId);

      const updated = await db.membership.update({
        where: { userId_workspaceId: { userId, workspaceId } },
        data: { role: request.body.role },
        include: { user: true },
      });
      bus.publish({ kind: "membership.changed", workspaceId, userId });
      return toMember(updated);
    },
  );

  app.delete(
    "/workspaces/:workspaceId/members/:userId",
    { schema: { tags: ["members"], params: MemberParams, response: { 204: z.null(), ...errors } } },
    async (request, reply) => {
      const user = requireUser(request);
      const { workspaceId, userId } = request.params;
      const role = await requireRole(db, user.id, workspaceId, "viewer");
      // Anyone can leave; only owners can remove others.
      if (userId !== user.id && role !== "owner") throw forbidden();
      const target = await db.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
      if (!target) throw notFound("Member");
      await assertNotLastOwner(workspaceId, userId);

      await db.membership.delete({ where: { userId_workspaceId: { userId, workspaceId } } });
      bus.publish({ kind: "membership.changed", workspaceId, userId });
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/workspaces/:workspaceId/invites",
    {
      schema: {
        tags: ["members"],
        params: WorkspaceParams,
        body: InviteInput,
        response: { 201: CreatedInvite, ...errors },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const { workspaceId } = request.params;
      await requireRole(db, user.id, workspaceId, "owner");

      const email = request.body.email.toLowerCase();
      const alreadyMember = await db.membership.findFirst({ where: { workspaceId, user: { email } } });
      if (alreadyMember) throw new HttpError(409, "conflict", "This person is already a member");

      const token = randomToken();
      const invite = await db.invite.create({
        data: {
          workspaceId,
          email,
          role: request.body.role,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
          createdById: user.id,
        },
      });
      return reply.code(201).send({
        id: invite.id,
        email: invite.email,
        role: request.body.role,
        token,
        expiresAt: invite.expiresAt.toISOString(),
      });
    },
  );

  app.post(
    "/invites/:token/accept",
    {
      schema: { tags: ["members"], params: z.object({ token: z.string() }), response: { 200: Workspace, ...errors } },
    },
    async (request) => {
      const user = requireUser(request);
      const invite = await db.invite.findUnique({
        where: { tokenHash: hashToken(request.params.token) },
        include: { workspace: true },
      });
      // Unknown, used, expired and someone else's invites all look the same.
      if (
        !invite ||
        invite.usedAt ||
        invite.expiresAt.getTime() <= Date.now() ||
        invite.email !== user.email.toLowerCase()
      ) {
        throw notFound("Invite");
      }

      const existing = await db.membership.findUnique({
        where: { userId_workspaceId: { userId: user.id, workspaceId: invite.workspaceId } },
      });
      if (existing) throw new HttpError(409, "conflict", "You are already a member of this workspace");

      await db.$transaction([
        db.membership.create({ data: { userId: user.id, workspaceId: invite.workspaceId, role: invite.role } }),
        db.invite.update({ where: { id: invite.id }, data: { usedAt: new Date() } }),
      ]);
      return toWorkspace(invite.workspace, invite.role);
    },
  );
};
