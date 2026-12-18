import { createServer } from "node:http";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { checkDatabaseConnection, prisma } from "./lib/prisma.js";
import { createEmailService } from "./services/email.service.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createUsersRouter } from "./routes/users.routes.js";
import { createVaultRouter } from "./routes/vault.routes.js";

const emailService = createEmailService();
const app = createApp({
  databaseCheck: checkDatabaseConnection,
  authRouter: createAuthRouter(prisma, emailService),
  usersRouter: createUsersRouter(prisma),
  vaultRouter: createVaultRouter(prisma)
});
const server = createServer(app);

server.listen(env.API_PORT, () => {
  console.info(`Vaultly API listening on http://localhost:${env.API_PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.info(`${signal} received; shutting down Vaultly API`);
  server.close(async (error) => {
    if (error) {
      console.error("HTTP server shutdown failed");
      process.exitCode = 1;
    }
    await prisma.$disconnect();
    process.exit();
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
