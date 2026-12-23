import type { AiDraftInput, AiProvider } from "@bugnest/shared";

export type ProviderResult = {
  /** Raw answer. The route checks it against AiDraftOutput before anyone sees it. */
  output: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
};

export interface DraftProvider {
  readonly name: AiProvider;
  readonly model: string;
  generate(input: AiDraftInput, signal: AbortSignal): Promise<ProviderResult>;
}

/** The model declined the request (e.g. a safety refusal). */
export class AiRefusedError extends Error {}
/** The provider could not be reached or returned an error. */
export class AiUnavailableError extends Error {}
