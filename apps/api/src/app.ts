import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { requestProtection } from "./middleware/request-protection.middleware.js";
import authRoutes from "./routes/auth.routes.js";
import { HttpError } from "./services/auth.service.js";

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.WEB_ORIGIN, credentials: true, methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type", "X-Vaultly-Request"] }));
app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());
app.use(requestProtection);
app.get("/health", (_req, res) => res.status(200).json({ status: "ok", service: "vaultly-api" }));
app.use("/api/v1/auth", authRoutes);
app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
const errors: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
  console.error("Unhandled API error", error);
  res.status(500).json({ error: "Internal server error" });
};
app.use(errors);
export default app;
