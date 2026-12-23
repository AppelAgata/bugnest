import type { FastifyReply, FastifyRequest } from "fastify";

const HEARTBEAT_MS = 15_000;

export type SseStream = {
  send: (data: { type: string }) => void;
  close: () => void;
  onClose: (fn: () => void) => void;
};

/**
 * Turns the response into a Server-Sent Events stream. Each event is sent as
 * `event: <type>` plus the JSON payload; a comment line every 15 s keeps proxies from closing it.
 */
export function openSseStream(request: FastifyRequest, reply: FastifyReply, extraHeaders: Record<string, string> = {}): SseStream {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no",
    "x-content-type-options": "nosniff",
    ...extraHeaders,
  });
  res.write("retry: 3000\n\n");

  const closeHandlers: Array<() => void> = [];
  let closed = false;
  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    for (const fn of closeHandlers) fn();
  };
  request.raw.on("close", cleanup);

  return {
    send(data) {
      if (closed) return;
      res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      cleanup();
      res.end();
    },
    onClose(fn) {
      closeHandlers.push(fn);
    },
  };
}
