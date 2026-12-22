import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "./generated/prisma/client.js";

export function createDb(url = process.env.DATABASE_URL ?? "file:./dev.db") {
  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}

export type Db = ReturnType<typeof createDb>;
