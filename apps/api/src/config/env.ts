import dotenv from "dotenv";
import { z } from "zod";

// Workspace scripts execute from apps/api. Load the root .env without
// overwriting variables already provided by the shell/hosting environment.
dotenv.config({ path: process.env.ENV_FILE ?? "../../.env" });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required")
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
  throw new Error(`Invalid API environment:\n${details}`);
}

export const env = parsed.data;
