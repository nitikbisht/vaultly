import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Resolve paths from this file so commands work from either the repo root or apps/api.
const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, "../../../../.env") });
dotenv.config({ path: resolve(here, "../../.env") });
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().url(),
  SESSION_COOKIE_NAME: z.string().default("vaultly_session"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default(""),
  PUBLIC_API_URL: z.string().url().default("http://localhost:4000")
});
const result = schema.safeParse(process.env);
if (!result.success) {
  console.error(result.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration");
}
export const env = result.data;
export const isProduction = env.NODE_ENV === "production";
