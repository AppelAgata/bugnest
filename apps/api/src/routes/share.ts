import {
  ApiError,
  CreatedShareLink,
  GuestCommentInput,
  SHARE_EXPIRY_MS,
  ShareLink,
  ShareLinkInput,
  SharedComment,
  SharedView,
} from "@bugnest/shared";
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireUser } from "../auth.js";
import type { Db } from "../db.js";
import type { EventBus } from "../events.js";
import { HttpError, forbidden, notFound } from "../errors.js";
import { reportInclude, shareLinkState, toShareLink, toSharedComment, toSharedReport } from "../mappers.js";
import { requireReportRole } from "../permissions.js";
import type { RateLimiter } from "../security/rate-limiter.js";
import { hashToken, randomToken } from "../security/tokens.js";

const errors = { 400: ApiError, 401: ApiError, 403: ApiError, 404: ApiError, 429: ApiError };
const ReportParams = z.object({ reportId: z.string() });
const TokenParams = z.object({ token: z.string() });
const createdBy = { select: { id: true, name: true } } as const;
const commentAuthor = { author: { select: { id: true, name: true } } } as const;

/** Shared pages carry a secret in the URL: never cache them and never send it on as a referrer. */
function noStore(reply: FastifyReply) {
  reply.header("cache-control", "no-store");
  reply.header("referrer-policy", "no-referrer");
}

type Opts = { db: Db; bus: EventBus; guestCommentLimiter: RateLimiter };

export const shareRoutes: FastifyPluginAsyncZod<Opts> = async (app, { db, bus, guestCommentLimiter }) => {
  // ----- Members manage links -----

  app.post(
    "/reports/:reportId/share-links",
    {
      schema: {
        tags: ["share links"],
        params: ReportParams,
        body: ShareLinkInput,
        response: { 201: CreatedShareLink, ...errors },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const { report } = await requireReportRole(db, user.id, request.params.reportId, "member");
      const token = randomToken();
      const link = await db.shareLink.create({
        data: {
          reportId: report.id,
          tokenHash: hashToken(token),
          permission: request.body.permission,
          expiresAt: new Date(Date.now() + SHARE_EXPIRY_MS[request.body.expiresIn]),
          createdById: user.id,
        },
        include: { createdBy },
      });
      return reply.code(201).send({ ...toShareLink(link), token });
    },
  );

  app.get(
    "/reports/:reportId/share-links",
    {
      schema: { tags: ["share links"], params: ReportParams, response: { 200: z.array(ShareLink), ...errors } },
    },
    async (request) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "member");
      const links = await db.shareLink.findMany({
        where: { reportId: request.params.reportId },
        include: { createdBy },
        orderBy: { createdAt: "desc" },
      });
      return links.map(toShareLink);
    },
  );

  app.delete(
    "/reports/:reportId/share-links/:linkId",
    {
      schema: {
        tags: ["share links"],
        params: ReportParams.extend({ linkId: z.string() }),
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      await requireReportRole(db, user.id, request.params.reportId, "member");
      const link = await db.shareLink.findFirst({
        where: { id: request.params.linkId, reportId: request.params.reportId },
      });
      if (!link) throw notFound("Share link");
      if (!link.revokedAt) {
        await db.shareLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
        bus.publish({ kind: "link.revoked", linkId: link.id });
      }
      return reply.code(204).send(null);
    },
  );

  // ----- Guests use links -----

  /** Unknown, expired and revoked tokens all return the same 404. */
  async function findActiveLink(token: string) {
    const link = await db.shareLink.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!link || shareLinkState(link) !== "active") throw notFound("Shared report");
    return link;
  }

  app.get(
    "/shared/:token",
    { schema: { tags: ["share links"], params: TokenParams, response: { 200: SharedView, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      const link = await findActiveLink(request.params.token);
      const report = await db.report.findUniqueOrThrow({ where: { id: link.reportId }, include: reportInclude });
      const comments = await db.comment.findMany({
        where: { reportId: link.reportId },
        include: commentAuthor,
        orderBy: { createdAt: "asc" },
      });
      return {
        permission: link.permission as SharedView["permission"],
        expiresAt: link.expiresAt.toISOString(),
        report: toSharedReport(report),
        comments: comments.map(toSharedComment),
      };
    },
  );

  app.post(
    "/shared/:token/comments",
    {
      schema: {
        tags: ["share links"],
        params: TokenParams,
        body: GuestCommentInput,
        response: { 201: SharedComment, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const link = await findActiveLink(request.params.token);
      if (link.permission !== "comment") throw forbidden("This link allows viewing only");
      if (!guestCommentLimiter.tryConsume(link.id)) {
        throw new HttpError(429, "rate_limited", "Too many comments through this link. Try again later");
      }
      const comment = await db.comment.create({
        data: { reportId: link.reportId, guestName: request.body.guestName, body: request.body.body },
        include: commentAuthor,
      });
      bus.publish({ kind: "comment.created", reportId: comment.reportId, commentId: comment.id });
      return reply.code(201).send(toSharedComment(comment));
    },
  );
};
