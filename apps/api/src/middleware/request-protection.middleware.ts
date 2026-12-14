import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";

const unsafe = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export function requestProtection(req: Request, res: Response, next: NextFunction) {
  if (!unsafe.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin !== env.WEB_ORIGIN || req.get("x-vaultly-request") !== "1") {
    return res.status(403).json({ error: "Request origin could not be verified" });
  }
  next();
}
