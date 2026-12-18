import express, { type Express, type NextFunction, type Request, type Response, type Router } from "express";
import helmet from "helmet";
import { HttpError } from "./utils/http-error.js";

export type AppDependencies = {
  databaseCheck: () => Promise<void>;
  authRouter?: Router;
  usersRouter?: Router;
  familyRouter?: Router;
  vaultRouter?: Router;
  corsAllowedOrigins?: readonly string[];
};

export function createApp(dependencies: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");

  // Bearer-token API: allow only explicitly configured browser origins.
  // This middleware must run before routes so OPTIONS preflight is answered.
  const allowedOrigins = new Set(
    (dependencies.corsAllowedOrigins ?? []).map((origin) => origin.trim()).filter(Boolean),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.header("Origin");
    const isAllowedOrigin = Boolean(origin && allowedOrigins.has(origin));

    if (isAllowedOrigin && origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
      res.setHeader("Access-Control-Max-Age", "600");
    }

    if (req.method === "OPTIONS") {
      if (!isAllowedOrigin) {
        res.status(403).json({ error: { code: "CORS_ORIGIN_DENIED", message: "This origin is not allowed." } });
        return;
      }
      res.status(204).end();
      return;
    }

    next();
  });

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
  if (dependencies.familyRouter) app.use("/api/v1/families", dependencies.familyRouter);
  if (dependencies.vaultRouter) app.use("/api/v1/vaults", dependencies.vaultRouter);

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
