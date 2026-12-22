import { buildApp } from "./app.js";
import { createDb } from "./db.js";

const db = createDb();
const app = await buildApp(db, { logger: true });
const port = Number(process.env.PORT ?? 3000);

const shutdown = async () => {
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port, host: "127.0.0.1" });
