import type { ReportStreamEvent, SharedStreamEvent } from "@bugnest/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireUser } from "../auth.js";
import type { Db } from "../db.js";
import { notFound } from "../errors.js";
import type { EventBus } from "../events.js";
import { reportInclude, shareLinkState, toComment, toReport, toSharedComment, toSharedReport } from "../mappers.js";
import { requireReportRole } from "../permissions.js";
import { openSseStream } from "../sse.js";
import { hashToken } from "../security/tokens.js";

const commentAuthor = { author: { select: { id: true, name: true } } } as const;

export const eventRoutes: FastifyPluginAsyncZod<{ db: Db; bus: EventBus }> = async (app, { db, bus }) => {
  /** Live updates of one report for members (viewer and up). */
  app.get(
    "/reports/:reportId/events",
    { schema: { tags: ["live updates"], params: z.object({ reportId: z.string() }) } },
    async (request, reply) => {
      const user = requireUser(request);
      const { report } = await requireReportRole(db, user.id, request.params.reportId, "viewer");
      const { id: reportId, workspaceId } = report;

      const stream = openSseStream(request, reply);
      const send = (e: ReportStreamEvent) => stream.send(e);
      const stillMember = async () =>
        !!(await db.membership.findUnique({ where: { userId_workspaceId: { userId: user.id, workspaceId } } }));
      const loseAccess = () => {
        send({ type: "access.lost" });
        stream.close();
      };

      // Events are handled one at a time, in order.
      let queue = Promise.resolve();
      const unsubscribe = bus.subscribe((event) => {
        queue = queue
          .then(async () => {
            if (event.kind === "membership.changed") {
              if (event.workspaceId === workspaceId && event.userId === user.id && !(await stillMember())) loseAccess();
              return;
            }
            if (!("reportId" in event) || event.reportId !== reportId) return;
            // Permissions are checked again on every event, not only when the stream opens.
            if (!(await stillMember())) return loseAccess();

            if (event.kind === "report.deleted") {
              send({ type: "report.deleted" });
              stream.close();
            } else if (event.kind === "report.updated") {
              const r = await db.report.findUnique({ where: { id: reportId }, include: reportInclude });
              if (r) send({ type: "report.updated", report: toReport(r) });
            } else if (event.kind === "comment.created") {
              const c = await db.comment.findUnique({ where: { id: event.commentId }, include: commentAuthor });
              if (c) send({ type: "comment.created", comment: toComment(c) });
            }
          })
          .catch((err) => request.log.error({ err }, "live update failed"));
      });
      stream.onClose(unsubscribe);
      send({ type: "ready" });
    },
  );

  /** Live updates for a guest with a share link. Closes when the link is revoked or expires. */
  app.get(
    "/shared/:token/events",
    { schema: { tags: ["live updates"], params: z.object({ token: z.string() }) } },
    async (request, reply) => {
      const link = await db.shareLink.findUnique({ where: { tokenHash: hashToken(request.params.token) } });
      if (!link || shareLinkState(link) !== "active") throw notFound("Shared report");

      const stream = openSseStream(request, reply, { "referrer-policy": "no-referrer" });
      const send = (e: SharedStreamEvent) => stream.send(e);
      const closeLink = () => {
        send({ type: "link.closed" });
        stream.close();
      };

      const untilExpiry = Math.max(0, link.expiresAt.getTime() - Date.now());
      // setTimeout cannot wait longer than about 24.8 days; links last at most 7.
      const expiryTimer = setTimeout(closeLink, untilExpiry);

      let queue = Promise.resolve();
      const unsubscribe = bus.subscribe((event) => {
        queue = queue
          .then(async () => {
            if (event.kind === "link.revoked" && event.linkId === link.id) return closeLink();
            if (!("reportId" in event) || event.reportId !== link.reportId) return;
            if (event.kind === "report.deleted") return closeLink();

            const current = await db.shareLink.findUnique({ where: { id: link.id } });
            if (!current || shareLinkState(current) !== "active") return closeLink();

            if (event.kind === "report.updated") {
              const r = await db.report.findUnique({ where: { id: link.reportId }, include: reportInclude });
              if (r) send({ type: "report.updated", report: toSharedReport(r) });
            } else if (event.kind === "comment.created") {
              const c = await db.comment.findUnique({ where: { id: event.commentId }, include: commentAuthor });
              if (c) send({ type: "comment.created", comment: toSharedComment(c) });
            }
          })
          .catch((err) => request.log.error({ err }, "live update failed"));
      });
      stream.onClose(() => {
        clearTimeout(expiryTimer);
        unsubscribe();
      });
      send({ type: "ready" });
    },
  );
};
