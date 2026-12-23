import { useEffect, useRef, useState } from "react";
import type { ZodType } from "zod";

export type StreamStatus = "connecting" | "live" | "closed";

/**
 * Subscribes to a Server-Sent Events endpoint. Every event is validated with `schema`.
 * `onEvent` may return "close" to stop listening (for example after access is lost).
 * EventSource reconnects by itself after network errors.
 */
export function useEventStream<T extends { type: string }>(
  url: string | null,
  types: readonly string[],
  schema: ZodType<T>,
  onEvent: (event: T) => void | "close",
): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!url) return;
    const source = new EventSource(url, { withCredentials: true });
    setStatus("connecting");

    const listener = (msg: MessageEvent<string>) => {
      const parsed = schema.safeParse(JSON.parse(msg.data));
      if (!parsed.success) return;
      if (parsed.data.type === "ready") setStatus("live");
      if (handler.current(parsed.data) === "close") {
        source.close();
        setStatus("closed");
      }
    };
    for (const type of types) source.addEventListener(type, listener as EventListener);
    source.onerror = () => {
      // CLOSED means the server refused (e.g. 401/404); otherwise the browser retries.
      setStatus(source.readyState === EventSource.CLOSED ? "closed" : "connecting");
    };
    return () => source.close();
    // `types` and `schema` are constants at every call site, so only `url` restarts the stream.
  }, [url]);

  return status;
}

export function LiveBadge({ status }: { status: StreamStatus }) {
  const label = { connecting: "Connecting…", live: "Live", closed: "Offline" }[status];
  return (
    <span className={`badge live-${status}`} data-testid="live-status" aria-live="polite">
      {label}
    </span>
  );
}
