import express, { type Express, type Request, type Response, type NextFunction } from "express";

export type AppDependencies = {
  databaseCheck: () => Promise<void>;
};

export function createApp(dependencies: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");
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

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    // Never serialize raw exception details to clients; a logger will be added
    // with the observability milestone and must apply the same redaction rules.
    console.error("Unhandled API error");
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
  });

  return app;
}
