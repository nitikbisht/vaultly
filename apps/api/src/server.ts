import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

async function main() {
  await prisma.$connect();
  const server = app.listen(env.PORT, () => console.info(`Vaultly API listening on http://localhost:${env.PORT}`));
  const shutdown = (signal: string) => {
    console.info(`${signal}: shutting down`);
    server.close(async () => { await prisma.$disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
main().catch(async (error) => { console.error("API startup failed", error); await prisma.$disconnect(); process.exit(1); });
