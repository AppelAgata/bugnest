/**
 * Counts failed logins per email in memory. After `maxFailures` failures within
 * `windowMs`, further attempts are refused until the window passes.
 * In-memory is enough for a single-process app; a shared store would be needed to scale out.
 */
export class LoginLimiter {
  private failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    this.failures.set(key, list);
    return list;
  }

  isBlocked(email: string): boolean {
    return this.recent(email.toLowerCase()).length >= this.maxFailures;
  }

  recordFailure(email: string): void {
    const key = email.toLowerCase();
    this.recent(key).push(this.now());
  }

  reset(email: string): void {
    this.failures.delete(email.toLowerCase());
  }
}
