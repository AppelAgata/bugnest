import type { FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "./db.js";
import { unauthorized } from "./errors.js";
import { hashToken, randomToken } from "./security/tokens.js";

export const SESSION_COOKIE = "bugnest_sid";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionUser = { id: string; email: string; name: string; createdAt: Date };

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export type CookieOptions = { secure: boolean };

/** Creates a new session (a new id on every login) and sets the cookie. */
export async function startSession(db: Db, reply: FastifyReply, userId: string, cookie: CookieOptions) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: cookie.secure,
    expires: expiresAt,
  });
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[SESSION_COOKIE];
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

/** Resolves the session cookie to a user. Expired sessions are deleted. */
export async function loadUser(db: Db, request: FastifyRequest): Promise<SessionUser | null> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true, createdAt: true } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.session.delete({ where: { id: session.id } });
    return null;
  }
  return session.user;
}

export function requireUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw unauthorized();
  return request.user;
}
