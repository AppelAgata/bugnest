import { ApiError, LoginInput, RegisterInput, User } from "@bugnest/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { endSession, requireUser, startSession, type CookieOptions } from "../auth.js";
import type { Db } from "../db.js";
import { HttpError } from "../errors.js";
import { toUser } from "../mappers.js";
import type { LoginLimiter } from "../security/login-limiter.js";
import { DUMMY_HASH, hashPassword, verifyPassword } from "../security/password.js";

type Opts = { db: Db; limiter: LoginLimiter; cookie: CookieOptions };

export const authRoutes: FastifyPluginAsyncZod<Opts> = async (app, { db, limiter, cookie }) => {
  app.post(
    "/auth/register",
    {
      schema: {
        tags: ["auth"],
        body: RegisterInput,
        response: { 201: User, 409: ApiError },
      },
    },
    async (request, reply) => {
      const email = request.body.email.toLowerCase();
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) throw new HttpError(409, "email_taken", "An account with this email already exists");

      const user = await db.user.create({
        data: { email, name: request.body.name, passwordHash: await hashPassword(request.body.password) },
      });
      await startSession(db, reply, user.id, cookie);
      return reply.code(201).send(toUser(user));
    },
  );

  app.post(
    "/auth/login",
    {
      schema: {
        tags: ["auth"],
        body: LoginInput,
        response: { 200: User, 401: ApiError, 429: ApiError },
      },
    },
    async (request, reply) => {
      const email = request.body.email.toLowerCase();
      if (limiter.isBlocked(email)) {
        throw new HttpError(429, "too_many_attempts", "Too many failed logins. Try again later");
      }

      const user = await db.user.findUnique({ where: { email } });
      // Always run a hash check, so a missing account is not faster than a wrong password.
      const ok = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, request.body.password);
      if (!user || !ok) {
        limiter.recordFailure(email);
        throw new HttpError(401, "invalid_credentials", "Wrong email or password");
      }

      limiter.reset(email);
      await startSession(db, reply, user.id, cookie);
      return toUser(user);
    },
  );

  app.post(
    "/auth/logout",
    { schema: { tags: ["auth"], response: { 204: z.null() } } },
    async (request, reply) => {
      await endSession(db, request, reply);
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/me",
    { schema: { tags: ["auth"], response: { 200: User, 401: ApiError } } },
    async (request) => toUser(requireUser(request)),
  );
};
