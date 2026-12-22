import { describe, expect, it } from "vitest";
import { LoginLimiter } from "../src/security/login-limiter.js";

describe("LoginLimiter", () => {
  it("blocks after the maximum number of failures and unblocks after the window", () => {
    let now = 0;
    const limiter = new LoginLimiter(3, 1000, () => now);

    limiter.recordFailure("a@x.io");
    limiter.recordFailure("A@x.io");
    expect(limiter.isBlocked("a@x.io")).toBe(false);
    limiter.recordFailure("a@x.io");
    expect(limiter.isBlocked("a@x.io")).toBe(true);

    now = 1001;
    expect(limiter.isBlocked("a@x.io")).toBe(false);
  });

  it("reset clears failures", () => {
    const limiter = new LoginLimiter(1, 1000);
    limiter.recordFailure("b@x.io");
    limiter.reset("b@x.io");
    expect(limiter.isBlocked("b@x.io")).toBe(false);
  });
});
