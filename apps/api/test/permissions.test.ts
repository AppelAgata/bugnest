import { describe, expect, it } from "vitest";
import { hasRole } from "../src/permissions.js";

describe("hasRole", () => {
  it.each([
    ["owner", "owner", true],
    ["owner", "viewer", true],
    ["member", "member", true],
    ["member", "owner", false],
    ["viewer", "member", false],
    ["viewer", "viewer", true],
  ] as const)("%s meets %s: %s", (actual, required, expected) => {
    expect(hasRole(actual, required)).toBe(expected);
  });
});
