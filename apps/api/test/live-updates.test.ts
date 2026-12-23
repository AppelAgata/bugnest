import { Report, Workspace } from "@bugnest/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventBus } from "../src/events.js";
import { createTestApp, csrf, sessionCookie } from "./helpers.js";

describe("EventBus", () => {
  it("delivers events to subscribers until they unsubscribe", () => {
    const bus = new EventBus();
    const seen: string[] = [];
    const off = bus.subscribe((e) => seen.push(e.kind));

    bus.publish({ kind: "report.updated", reportId: "r1" });
    off();
    bus.publish({ kind: "report.deleted", reportId: "r1" });

    expect(seen).toEqual(["report.updated"]);
    expect(bus.listenerCount()).toBe(0);
  });
});

describe("live update streams", () => {
  const bus = new EventBus();
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let base: string;
  let cookie: string;
  let report: Report;

  beforeAll(async () => {
    t = await createTestApp({ bus });
    base = await t.app.listen({ port: 0, host: "127.0.0.1" });
    const reg = await t.app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: csrf,
      payload: { email: "live@test.io", password: "password123", name: "Live" },
    });
    cookie = sessionCookie(reg);
    const ws = Workspace.parse(
      (await t.app.inject({ method: "POST", url: "/api/workspaces", headers: { ...csrf, cookie }, payload: { name: "W" } })).json(),
    );
    report = Report.parse(
      (
        await t.app.inject({
          method: "POST",
          url: `/api/workspaces/${ws.id}/reports`,
          headers: { ...csrf, cookie },
          payload: { title: "Live bug", steps: ["a"], expected: "b", actual: "c", severity: "minor", priority: "low" },
        })
      ).json(),
    );
  });
  afterAll(() => t.close());

  it("removes its subscription when the client disconnects", async () => {
    const before = bus.listenerCount();
    const controller = new AbortController();
    const res = await fetch(`${base}/api/reports/${report.id}/events`, { headers: { cookie }, signal: controller.signal });
    const reader = res.body!.getReader();
    await reader.read(); // first bytes arrived: the stream is open
    expect(bus.listenerCount()).toBe(before + 1);

    controller.abort();
    await expect.poll(() => bus.listenerCount(), { timeout: 2000 }).toBe(before);
  });

  it("sends SSE headers that stop caching and buffering", async () => {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/reports/${report.id}/events`, { headers: { cookie }, signal: controller.signal });

    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    controller.abort();
  });
});
