import { z } from "zod";

/** Response of GET /api/health. Shared by the API, the web app and the tests. */
export const HealthResponse = z.object({
  status: z.literal("ok"),
  database: z.enum(["ok", "error"]),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** One error shape for every API error. */
export const ApiError = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;
