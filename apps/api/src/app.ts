import express, { type Express, type NextFunction, type Request, type Response, type Router } from "express";
import helmet from "helmet";
import { HttpError } from "./utils/http-error.js";

export type AppDependencies = {
  databaseCheck: () => Promise<void>;
  authRouter?: Router;
  usersRouter?: Router;
};

export function createApp(dependencies: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health/live", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok", service: "vaultly-api", version: "v1" });
  });

  app.get("/api/v1/health/ready", async (_req: Request, res: Response) => {
    try {
      await dependencies.databaseCheck();
      res.status(200).json({ status: "ready", dependencies: { database: "connected" } });
    } catch {
      res.status(503).json({ status: "not_ready", dependencies: { database: "unavailable" } });
    }
  });

  if (dependencies.authRouter) app.use("/api/v1/auth", dependencies.authRouter);
  if (dependencies.usersRouter) app.use("/api/v1/users", dependencies.usersRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    // Do not log request bodies, tokens, passwords, or raw provider errors.
    console.error("Unhandled API error");
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
  });

  return app;
}
