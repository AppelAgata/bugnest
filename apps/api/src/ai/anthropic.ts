import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { AiDraftInput } from "@bugnest/shared";
import { z } from "zod";
import { SYSTEM_PROMPT, userMessage } from "./prompt.js";
import { AiRefusedError, AiUnavailableError, type DraftProvider, type ProviderResult } from "./provider.js";

/**
 * Shape requested from the model. Kept loose (no length limits) because structured outputs
 * support only part of JSON Schema; the route then checks the answer against the strict
 * AiDraftOutput schema and rejects anything that does not fit.
 */
const ModelOutput = z.object({
  report: z.object({
    title: z.string(),
    steps: z.array(z.string()),
    expected: z.string(),
    actual: z.string(),
    severity: z.enum(["critical", "major", "minor", "trivial"]),
    priority: z.enum(["high", "medium", "low"]),
    environment: z.string().nullable(),
  }),
  testCases: z.array(
    z.object({
      title: z.string(),
      preconditions: z.string().nullable(),
      steps: z.array(z.string()),
      expected: z.string(),
      type: z.enum(["positive", "negative", "edge"]),
    }),
  ),
  missingInfo: z.array(z.string()),
  confidence: z.enum(["low", "medium", "high"]),
});

export class AnthropicProvider implements DraftProvider {
  readonly name = "anthropic" as const;
  private readonly client: Anthropic;

  constructor(
    readonly model: string,
    timeoutMs: number,
    /** For tests only: point the SDK at a local stand-in server. */
    clientOptions: { baseURL?: string; apiKey?: string } = {},
  ) {
    // The key comes from ANTHROPIC_API_KEY (or a local `ant auth login` profile). Never from code.
    this.client = new Anthropic({ timeout: timeoutMs, maxRetries: 1, ...clientOptions });
  }

  async generate(input: AiDraftInput, signal: AbortSignal): Promise<ProviderResult> {
    let response;
    try {
      // create(), not parse(): parse() throws on an empty answer before stop_reason can be read,
      // which would turn a refusal into a generic error.
      response = await this.client.beta.messages.create(
        {
          model: this.model,
          max_tokens: 16000,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: userMessage(input) }],
          output_config: { effort: "medium", format: betaZodOutputFormat(ModelOutput) },
          // If the model declines on safety grounds, the API retries on a fallback model.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      );
    } catch (err) {
      if (signal.aborted) throw err;
      throw new AiUnavailableError(err instanceof Error ? err.message : "Claude API error");
    }

    if (response.stop_reason === "refusal") throw new AiRefusedError("The model declined this request");

    let output: unknown = null;
    if (response.stop_reason !== "max_tokens") {
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      try {
        output = JSON.parse(text);
      } catch {
        output = null; // reported as an unusable answer by the route
      }
    }
    return {
      output,
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  }
}
