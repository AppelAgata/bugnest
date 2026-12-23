import { AiProvider } from "@bugnest/shared";
import { AnthropicProvider } from "./anthropic.js";
import { FakeProvider } from "./fake.js";
import type { DraftProvider } from "./provider.js";

export const DEFAULT_MODEL = "claude-opus-5-5";

/** Chooses the provider from AI_PROVIDER (default: fake, so nothing is spent by accident). */
export function providerFromEnv(env = process.env): DraftProvider {
  const name = AiProvider.parse(env.AI_PROVIDER ?? "fake");
  if (name === "anthropic") return new AnthropicProvider(env.AI_MODEL ?? DEFAULT_MODEL, aiTimeoutMs(env));
  return new FakeProvider();
}

export function aiTimeoutMs(env = process.env): number {
  return Number(env.AI_TIMEOUT_MS ?? 60_000);
}
