import { AiDraft, AiDraftInput, AiDraftOutput, AiStatus, ApiError, type ErrorCode } from "@bugnest/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AiRefusedError, type DraftProvider } from "../ai/provider.js";
import { requireUser } from "../auth.js";
import type { Db } from "../db.js";
import { HttpError } from "../errors.js";
import { requireRole } from "../permissions.js";
import type { RateLimiter } from "../security/rate-limiter.js";

type Opts = { db: Db; provider: DraftProvider; timeoutMs: number; limiter: RateLimiter };

const FAILURES: Record<string, { status: number; code: ErrorCode; message: string }> = {
  timeout: { status: 504, code: "ai_timeout", message: "The AI assistant took too long. Try again or write the report yourself." },
  refused: { status: 422, code: "ai_refused", message: "The AI assistant declined this description. Write the report yourself." },
  invalid: { status: 502, code: "ai_invalid_output", message: "The AI assistant returned an unusable answer. Try again." },
  unavailable: { status: 502, code: "ai_unavailable", message: "The AI assistant is not available right now. Try again later." },
};

export const aiRoutes: FastifyPluginAsyncZod<Opts> = async (app, { db, provider, timeoutMs, limiter }) => {
  app.get("/ai/status", { schema: { tags: ["ai"], response: { 200: AiStatus, 401: ApiError } } }, async (request) => {
    requireUser(request);
    return { provider: provider.name, model: provider.model };
  });

  app.post(
    "/workspaces/:workspaceId/ai/drafts",
    {
      schema: {
        tags: ["ai"],
        params: z.object({ workspaceId: z.string() }),
        body: AiDraftInput,
        response: { 201: AiDraft, 400: ApiError, 401: ApiError, 403: ApiError, 404: ApiError, 422: ApiError, 429: ApiError, 502: ApiError, 504: ApiError },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const { workspaceId } = request.params;
      await requireRole(db, user.id, workspaceId, "member");
      if (!limiter.tryConsume(user.id)) {
        throw new HttpError(429, "rate_limited", "You reached the limit of AI drafts for now. Try again in an hour.");
      }

      const started = Date.now();
      const signal = AbortSignal.timeout(timeoutMs);
      let failure: keyof typeof FAILURES | null = null;
      let output: AiDraftOutput | null = null;
      let usage = { model: provider.model, inputTokens: 0, outputTokens: 0 };

      try {
        const result = await provider.generate(request.body, signal);
        usage = { model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
        const parsed = AiDraftOutput.safeParse(result.output);
        if (parsed.success) output = parsed.data;
        else {
          failure = "invalid";
          request.log.warn({ issues: parsed.error.issues }, "AI output did not match the schema");
        }
      } catch (err) {
        failure = signal.aborted ? "timeout" : err instanceof AiRefusedError ? "refused" : "unavailable";
        if (failure === "unavailable") request.log.error({ err }, "AI provider failed");
      }

      // Every call is stored, failed ones too: this is the data for the evaluation.
      const draft = await db.aiDraft.create({
        data: {
          workspaceId,
          userId: user.id,
          input: JSON.stringify(request.body),
          output: output ? JSON.stringify(output) : null,
          error: failure ? FAILURES[failure]!.code : null,
          provider: provider.name,
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          durationMs: Date.now() - started,
        },
      });

      if (failure || !output) {
        const f = FAILURES[failure ?? "invalid"]!;
        throw new HttpError(f.status, f.code, f.message);
      }
      return reply.code(201).send({
        id: draft.id,
        output,
        provider: provider.name,
        model: usage.model,
        createdAt: draft.createdAt.toISOString(),
      });
    },
  );
};
