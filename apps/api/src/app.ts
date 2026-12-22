import Fastify, { type FastifyServerOptions } from "fastify";
import type { ApiError, HealthResponse } from "@bugnest/shared";
import type { Db } from "./db.js";

export const VERSION = "0.0.0";

export function buildApp(db: Db, opts: FastifyServerOptions = {}) {
  const app = Fastify(opts);

  app.get("/api/health", async (): Promise<HealthResponse> => {
    let database: HealthResponse["database"] = "ok";
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      database = "error";
    }
    return { status: "ok", database, version: VERSION };
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ApiError = {
      error: { code: "not_found", message: `Route ${request.method} ${request.url} not found` },
    };
    return reply.code(404).send(body);
  });

  return app;
}
