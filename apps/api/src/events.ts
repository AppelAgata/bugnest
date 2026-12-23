import { EventEmitter } from "node:events";

/**
 * What happened, with ids only. Each open stream loads the data itself, so it can
 * check permissions and shape the data for its audience (member or guest).
 */
export type BusEvent =
  | { kind: "report.updated"; reportId: string }
  | { kind: "report.deleted"; reportId: string }
  | { kind: "comment.created"; reportId: string; commentId: string }
  | { kind: "link.revoked"; linkId: string }
  | { kind: "membership.changed"; workspaceId: string; userId: string };

/**
 * In-process event bus. Enough for one server process; running several would need
 * a shared channel (for example Postgres LISTEN/NOTIFY or Redis pub/sub).
 */
export class EventBus {
  private emitter = new EventEmitter().setMaxListeners(0);

  publish(event: BusEvent): void {
    this.emitter.emit("event", event);
  }

  subscribe(listener: (event: BusEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => this.emitter.off("event", listener);
  }

  listenerCount(): number {
    return this.emitter.listenerCount("event");
  }
}
