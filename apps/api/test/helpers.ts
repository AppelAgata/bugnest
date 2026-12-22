import { copyFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { CSRF_HEADER, CSRF_HEADER_VALUE } from "@bugnest/shared";
import { inject } from "vitest";
import { buildApp, type AppOptions } from "../src/app.js";
import { createDb } from "../src/db.js";

/** A fresh app on its own copy of the migrated database. */
export async function createTestApp(opts: AppOptions = {}) {
  const template = inject("templateDb");
  const file = join(dirname(template), `${randomUUID()}.db`);
  copyFileSync(template, file);
  const db = createDb(`file:${file}`);
  const app = await buildApp(db, opts);
  return {
    app,
    db,
    close: async () => {
      await app.close();
      await db.$disconnect();
    },
  };
}

export const csrf = { [CSRF_HEADER]: CSRF_HEADER_VALUE };

/** Reads the session cookie from a response, ready to send back in a `cookie` header. */
export function sessionCookie(res: { cookies: Array<{ name: string; value: string }> }): string {
  const c = res.cookies.find((x) => x.name === "bugnest_sid");
  if (!c) throw new Error("No session cookie in response");
  return `${c.name}=${c.value}`;
}
