import type { AiDraftInput, AiDraftOutput } from "@bugnest/shared";
import { AiRefusedError, AiUnavailableError, type DraftProvider, type ProviderResult } from "./provider.js";

const BROWSERS = /\b(chrome|firefox|safari|edge|opera)\b[^,.;\n]*/i;
const DEVICES = /\b(iphone|ipad|android|pixel|galaxy|windows|macos|linux)\b[^,.;\n]*/i;

/**
 * A deterministic stand-in for the model, used in tests and CI so they cost nothing.
 * Markers in the description trigger failure modes:
 * [fake:error], [fake:timeout], [fake:refuse], [fake:invalid].
 */
export class FakeProvider implements DraftProvider {
  readonly name = "fake" as const;
  readonly model = "fake-v1";

  constructor(private readonly delayMs = 300) {}

  async generate(input: AiDraftInput, signal: AbortSignal): Promise<ProviderResult> {
    const text = input.description;
    if (text.includes("[fake:timeout]")) await sleep(60_000, signal);
    await sleep(this.delayMs, signal);
    if (text.includes("[fake:error]")) throw new AiUnavailableError("Fake provider error");
    if (text.includes("[fake:refuse]")) throw new AiRefusedError("Fake refusal");
    if (text.includes("[fake:invalid]")) {
      return { output: { report: { title: "x" }, testCases: [] }, model: this.model, inputTokens: 10, outputTokens: 5 };
    }
    return { output: draftFrom(input), model: this.model, inputTokens: text.length, outputTokens: 400 };
  }
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    });
  });
}

function draftFrom(input: AiDraftInput): AiDraftOutput {
  const clean = input.description.replace(/\[fake:[a-z]+\]/g, "").trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const first = sentences[0] ?? clean;
  const title = first.length > 90 ? `${first.slice(0, 87)}...` : first;
  const environment =
    input.environment || [clean.match(BROWSERS)?.[0], clean.match(DEVICES)?.[0]].filter(Boolean).join(", ") || null;
  const missingInfo: string[] = [];
  if (!environment) missingInfo.push("Which browser or device, and which version?");
  if (!/\b(error|message|code|says|shows)\b/i.test(clean)) missingInfo.push("Is any error message shown? If so, what does it say exactly?");

  const steps = sentences.length > 1 ? sentences.slice(0, 6) : [`Open ${input.appName ?? "the application"}`, first];
  return {
    report: {
      title: title.length >= 3 ? title : "Unclear bug description",
      steps,
      expected: "The feature works as described in the requirements.",
      actual: first,
      severity: /\b(crash|data loss|security|cannot log in|payment)\b/i.test(clean) ? "critical" : "major",
      priority: "medium",
      environment: environment ? environment.slice(0, 200) : null,
    },
    testCases: [
      {
        title: `Happy path: ${title}`.slice(0, 200),
        preconditions: null,
        steps,
        expected: "The flow completes without the reported problem.",
        type: "positive",
      },
      {
        title: "Invalid input is rejected with a clear message",
        preconditions: null,
        steps: [...steps.slice(0, -1), "Enter invalid or empty data", "Submit"],
        expected: "A validation message explains what to fix; nothing is saved.",
        type: "negative",
      },
      {
        title: "Boundary values are handled",
        preconditions: null,
        steps: [...steps.slice(0, -1), "Use the minimum and maximum allowed values"],
        expected: "Both limits are accepted and shown correctly.",
        type: "edge",
      },
    ],
    missingInfo,
    confidence: missingInfo.length === 0 ? "high" : missingInfo.length === 1 ? "medium" : "low",
  };
}
