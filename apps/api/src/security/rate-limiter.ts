/** Allows at most `max` events per key within `windowMs` (sliding window, in memory). */
export class RateLimiter {
  private events = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records an event and returns false if the key is over its limit. */
  tryConsume(key: string): boolean {
    const cutoff = this.now() - this.windowMs;
    const list = (this.events.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length >= this.max) {
      this.events.set(key, list);
      return false;
    }
    list.push(this.now());
    this.events.set(key, list);
    return true;
  }
}
