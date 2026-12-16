import { createServer } from "node:http";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { checkDatabaseConnection, prisma } from "./lib/prisma.js";
import { createEmailService } from "./services/email.service.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createUsersRouter } from "./routes/users.routes.js";
import { createFamilyRouter } from "./routes/family.routes.js";

const emailService = createEmailService();
const configuredOrigins = env.CORS_ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
const developmentOrigins = [
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://192.168.0.179:8081",
];
const app = createApp({
  databaseCheck: checkDatabaseConnection,
  authRouter: createAuthRouter(prisma, emailService),
  usersRouter: createUsersRouter(prisma),
  familyRouter: createFamilyRouter(prisma, emailService),
  corsAllowedOrigins: env.NODE_ENV === "development"
    ? [...developmentOrigins, ...configuredOrigins]
    : configuredOrigins,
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
