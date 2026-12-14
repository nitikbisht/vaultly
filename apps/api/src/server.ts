import { createServer } from "node:http";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { checkDatabaseConnection, prisma } from "./lib/prisma.js";

const app = createApp({ databaseCheck: checkDatabaseConnection });
const server = createServer(app);

server.listen(env.API_PORT, () => {
  console.info(`Vaultly API listening on http://localhost:${env.API_PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.info(`${signal} received; shutting down Vaultly API`);
  server.close(async (error) => {
    if (error) {
      console.error("HTTP server shutdown failed", error);
      process.exitCode = 1;
    }
    await prisma.$disconnect();
    process.exit();
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
