import type { ErrorCode } from "@bugnest/shared";

/** An error that maps directly to an API error response. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const unauthorized = () => new HttpError(401, "unauthorized", "Log in to continue");
export const notFound = (what = "Resource") => new HttpError(404, "not_found", `${what} not found`);
export const forbidden = (message = "Your role does not allow this action") =>
  new HttpError(403, "forbidden", message);
