import type { APIRequestContext } from "@playwright/test";
import { API_URL } from "./fixtures";

type Event = { type: string; [key: string]: unknown };

/**
 * Opens a Server-Sent Events stream with Node's fetch, because Playwright's request
 * context waits for the whole body and cannot read a stream that never ends.
 */
export async function openStream(path: string, as?: APIRequestContext) {
  const cookies = as ? (await as.storageState()).cookies : [];
  const cookie = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const controller = new AbortController();
  const res = await fetch(`${API_URL}${path}`, {
    headers: cookie ? { cookie } : {},
    signal: controller.signal,
  });

  const events: Event[] = [];
  const waiters: Array<() => void> = [];
  let ended = false;
  let resolveEnded = () => {};
  const endedPromise = new Promise<void>((r) => (resolveEnded = r));
  const wake = () => waiters.splice(0).forEach((w) => w());

  if (res.ok && res.body) {
    void (async () => {
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) >= 0) {
            const block = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            const data = block
              .split("\n")
              .filter((l) => l.startsWith("data: "))
              .map((l) => l.slice(6))
              .join("\n");
            if (data) {
              events.push(JSON.parse(data) as Event);
              wake();
            }
          }
        }
      } catch {
        // aborted by close()
      }
      ended = true;
      resolveEnded();
      wake();
    })();
  } else {
    ended = true;
    resolveEnded();
  }

  let cursor = 0;
  return {
    status: res.status,
    contentType: res.headers.get("content-type"),
    /** Waits for the next event of this type (skipping others) and returns it. */
    async next<T extends Event = Event>(type: string, timeoutMs = 5000): Promise<T> {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const idx = events.findIndex((e, i) => i >= cursor && e.type === type);
        if (idx >= 0) {
          cursor = idx + 1;
          return events[idx] as T;
        }
        if (ended) throw new Error(`Stream ended before "${type}". Got: ${events.map((e) => e.type).join(", ")}`);
        const left = deadline - Date.now();
        if (left <= 0) throw new Error(`No "${type}" event within ${timeoutMs} ms. Got: ${events.map((e) => e.type).join(", ")}`);
        await new Promise<void>((r) => {
          waiters.push(r);
          setTimeout(r, left);
        });
      }
    },
    /** Resolves when the server closes the stream. */
    ended: (timeoutMs = 5000) =>
      Promise.race([
        endedPromise,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Stream still open")), timeoutMs)),
      ]),
    types: () => events.map((e) => e.type),
    close: () => controller.abort(),
  };
}
