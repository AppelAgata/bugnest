import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { CSRF_HEADER, CSRF_HEADER_VALUE, HealthResponse, type ApiError } from "@bugnest/shared";
import Fastify, { type FastifyServerOptions } from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { aiTimeoutMs, providerFromEnv } from "./ai/index.js";
import type { DraftProvider } from "./ai/provider.js";
import { loadUser } from "./auth.js";
import type { Db } from "./db.js";
import { HttpError } from "./errors.js";
import { EventBus } from "./events.js";
import { authRoutes } from "./routes/auth.js";
import { aiRoutes } from "./routes/ai.js";
import { eventRoutes } from "./routes/events.js";
import { reportRoutes } from "./routes/reports.js";
import { shareRoutes } from "./routes/share.js";
import { workspaceRoutes } from "./routes/workspaces.js";
import { LoginLimiter } from "./security/login-limiter.js";
import { RateLimiter } from "./security/rate-limiter.js";

export const VERSION = "0.1.0";

export type AppOptions = FastifyServerOptions & {
  /** Set the Secure flag on the session cookie. On by default in production. */
  secureCookies?: boolean;
  loginLimiter?: LoginLimiter;
  /** Guest comments allowed per share link. Default: 20 per hour. */
  guestCommentLimiter?: RateLimiter;
  bus?: EventBus;
  aiProvider?: DraftProvider;
  aiTimeoutMs?: number;
  /** AI drafts allowed per user. Default: 20 per hour. */
  aiLimiter?: RateLimiter;
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(db: Db, opts: AppOptions = {}) {
  const { secureCookies = process.env.NODE_ENV === "production", loginLimiter = new LoginLimiter(), guestCommentLimiter = new RateLimiter(20, 60 * 60 * 1000),
    bus = new EventBus(),
    aiProvider = providerFromEnv(),
    aiTimeoutMs: timeoutMs = aiTimeoutMs(),
    aiLimiter = new RateLimiter(20, 60 * 60 * 1000),
    ...fastifyOpts
  } =
    opts;
  // Live-update streams never go idle, so close them instead of waiting on shutdown.
  const app = Fastify({ forceCloseConnections: true, ...fastifyOpts }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet);
  await app.register(cookie);
  await app.register(swagger, {
    openapi: {
      info: { title: "BugNest API", version: VERSION },
      components: {
        securitySchemes: { session: { type: "apiKey", in: "cookie", name: "bugnest_sid" } },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs", staticCSP: true });

  app.decorateRequest("user", null);

  // CSRF: browsers cannot add a custom header to a cross-site form post, so requiring one
  // on every state-changing request blocks CSRF together with the SameSite=Lax cookie.
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method) || !request.url.startsWith("/api/")) return;
    if (request.headers[CSRF_HEADER] !== CSRF_HEADER_VALUE) {
      throw new HttpError(403, "csrf_header_missing", `Send the ${CSRF_HEADER}: ${CSRF_HEADER_VALUE} header`);
    }
  });

  app.addHook("preHandler", async (request) => {
    request.user = await loadUser(db, request);
  });

  app.setErrorHandler((err, request, reply) => {
    const send = (status: number, error: ApiError["error"]) => reply.code(status).send({ error });

    if (err instanceof HttpError) {
      return send(err.statusCode, { code: err.code, message: err.message, details: err.details });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      return send(400, {
        code: "validation_error",
        message: "The request does not match the schema",
        details: err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
      });
    }
    if (isResponseSerializationError(err)) {
      request.log.error({ err }, "response does not match its schema");
      return send(500, { code: "internal_error", message: "Something went wrong" });
    }
    const status = (err as { statusCode?: number }).statusCode;
    const message = err instanceof Error ? err.message : "Bad request";
    if (status && status >= 400 && status < 500) {
      return send(status, { code: "validation_error", message });
    }
    request.log.error({ err }, "unhandled error");
    return send(500, { code: "internal_error", message: "Something went wrong" });
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ApiError = {
      error: { code: "not_found", message: `Route ${request.method} ${request.url} not found` },
    };
    return reply.code(404).send(body);
  });

  app.get(
    "/api/health",
    { schema: { tags: ["system"], response: { 200: HealthResponse } } },
    async () => {
      let database: HealthResponse["database"] = "ok";
      try {
        await db.$queryRaw`SELECT 1`;
      } catch {
        database = "error";
      }
      return { status: "ok" as const, database, version: VERSION };
    },
  );

  app.get("/api/openapi.json", { schema: { hide: true } }, async () => app.swagger());

  const cookieOpts = { secure: secureCookies };
  await app.register(authRoutes, { prefix: "/api", db, limiter: loginLimiter, cookie: cookieOpts });
  await app.register(workspaceRoutes, { prefix: "/api", db, bus });
  await app.register(reportRoutes, { prefix: "/api", db, bus });
  await app.register(shareRoutes, { prefix: "/api", db, bus, guestCommentLimiter });
  await app.register(eventRoutes, { prefix: "/api", db, bus });
  await app.register(aiRoutes, { prefix: "/api", db, provider: aiProvider, timeoutMs, limiter: aiLimiter });

  return app;
}
