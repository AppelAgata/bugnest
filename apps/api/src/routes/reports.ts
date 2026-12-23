import {
  ApiError,
  Comment,
  CommentInput,
  Report,
  ReportInput,
  ReportListQuery,
  ReportUpdate,
} from "@bugnest/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireUser } from "../auth.js";
import type { Db } from "../db.js";
import type { EventBus } from "../events.js";
import { HttpError } from "../errors.js";
import { reportInclude, toComment, toReport } from "../mappers.js";
import { requireReportRole, requireRole } from "../permissions.js";

const WorkspaceParams = z.object({ workspaceId: z.string() });
const ReportParams = z.object({ reportId: z.string() });
const errors = { 400: ApiError, 401: ApiError, 403: ApiError, 404: ApiError, 409: ApiError };

export const reportRoutes: FastifyPluginAsyncZod<{ db: Db; bus: EventBus }> = async (app, { db, bus }) => {
  app.get(
    "/workspaces/:workspaceId/reports",
    {
      schema: {
        tags: ["reports"],
        params: WorkspaceParams,
        querystring: ReportListQuery,
        response: { 200: z.array(Report), ...errors },
      },
    },
    async (request) => {
      const user = requireUser(request);
      await requireRole(db, user.id, request.params.workspaceId, "viewer");
      const reports = await db.report.findMany({
        where: { workspaceId: request.params.workspaceId, status: request.query.status },
        include: reportInclude,
        orderBy: { createdAt: "desc" },
      });
      return reports.map(toReport);
    },
  );

  app.post(
    "/workspaces/:workspaceId/reports",
    {
      schema: {
        tags: ["reports"],
        params: WorkspaceParams,
        body: ReportInput,
        response: { 201: Report, ...errors },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const { workspaceId } = request.params;
      await requireRole(db, user.id, workspaceId, "member");
      const { steps, environment, testCases = [], aiDraftId, ...rest } = request.body;

      if (aiDraftId) {
        // A draft can be used once, only in its own workspace, and only if it succeeded.
        const draft = await db.aiDraft.findUnique({ where: { id: aiDraftId }, include: { report: true } });
        if (!draft || draft.workspaceId !== workspaceId || !draft.output || draft.report) {
          throw new HttpError(400, "validation_error", "This AI draft cannot be used");
        }
      }

      const report = await db.report.create({
        data: {
          ...rest,
          steps: JSON.stringify(steps),
          environment: environment ?? null,
          workspaceId,
          createdById: user.id,
          aiDraftId: aiDraftId ?? null,
          testCases: {
            create: testCases.map((t, position) => ({ ...t, steps: JSON.stringify(t.steps), position })),
          },
        },
        include: reportInclude,
      });
      return reply.code(201).send(toReport(report));
    },
  );

  app.get(
    "/reports/:reportId",
    { schema: { tags: ["reports"], params: ReportParams, response: { 200: Report, ...errors } } },
    async (request) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "viewer");
      const report = await db.report.findUniqueOrThrow({
        where: { id: request.params.reportId },
        include: reportInclude,
      });
      return toReport(report);
    },
  );

  app.patch(
    "/reports/:reportId",
    {
      schema: {
        tags: ["reports"],
        params: ReportParams,
        body: ReportUpdate,
        response: { 200: Report, ...errors },
      },
    },
    async (request) => {
      const user = requireUser(request);
      const { report } = await requireReportRole(db, user.id, request.params.reportId, "member");
      const { version, steps, assigneeId, ...rest } = request.body;

      if (assigneeId) {
        const assigneeIsMember = await db.membership.findUnique({
          where: { userId_workspaceId: { userId: assigneeId, workspaceId: report.workspaceId } },
        });
        if (!assigneeIsMember) {
          throw new HttpError(400, "validation_error", "The assignee must be a member of the workspace");
        }
      }

      // Optimistic locking: the update only applies if nobody changed the report in between.
      const { count } = await db.report.updateMany({
        where: { id: report.id, version },
        data: {
          ...rest,
          ...(steps ? { steps: JSON.stringify(steps) } : {}),
          ...(assigneeId !== undefined ? { assigneeId } : {}),
          version: { increment: 1 },
        },
      });
      if (count === 0) {
        throw new HttpError(409, "version_conflict", "The report was changed by someone else. Reload and try again", {
          currentVersion: (await db.report.findUnique({ where: { id: report.id } }))?.version,
        });
      }

      const updated = await db.report.findUniqueOrThrow({ where: { id: report.id }, include: reportInclude });
      bus.publish({ kind: "report.updated", reportId: report.id });
      return toReport(updated);
    },
  );

  app.delete(
    "/reports/:reportId",
    { schema: { tags: ["reports"], params: ReportParams, response: { 204: z.null(), ...errors } } },
    async (request, reply) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "owner");
      await db.report.delete({ where: { id: request.params.reportId } });
      bus.publish({ kind: "report.deleted", reportId: request.params.reportId });
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/reports/:reportId/comments",
    { schema: { tags: ["comments"], params: ReportParams, response: { 200: z.array(Comment), ...errors } } },
    async (request) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "viewer");
      const comments = await db.comment.findMany({
        where: { reportId: request.params.reportId },
        include: { author: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });
      return comments.map(toComment);
    },
  );

  app.post(
    "/reports/:reportId/comments",
    {
      schema: {
        tags: ["comments"],
        params: ReportParams,
        body: CommentInput,
        response: { 201: Comment, ...errors },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "member");
      const comment = await db.comment.create({
        data: { reportId: request.params.reportId, authorId: user.id, body: request.body.body },
        include: { author: { select: { id: true, name: true } } },
      });
      bus.publish({ kind: "comment.created", reportId: comment.reportId, commentId: comment.id });
      return reply.code(201).send(toComment(comment));
    },
  );
};
