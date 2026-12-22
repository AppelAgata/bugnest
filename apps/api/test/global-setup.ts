import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    templateDb: string;
  }
}

/** Builds one migrated database. Each test file then works on its own copy of it. */
export default function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), "bugnest-test-"));
  const templateDb = join(dir, "template.db");
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: `file:${templateDb}` },
    stdio: "ignore",
  });
  project.provide("templateDb", templateDb);
  return () => rmSync(dir, { recursive: true, force: true });
}
