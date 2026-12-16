import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: process.env.ENV_FILE ?? "../../.env" });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32, "AUTH_ACCESS_TOKEN_SECRET must be at least 32 characters"),
  AUTH_ISSUER: z.string().default("vaultly-api"),
  AUTH_AUDIENCE: z.string().default("vaultly-mobile"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  EMAIL_PROVIDER: z.enum(["file", "resend"]).default("file"),
  EMAIL_FROM: z.string().default("Vaultly <no-reply@example.test>"),
  RESEND_API_KEY: z.string().optional(),
  APP_DEEP_LINK_SCHEME: z.string().regex(/^[a-z][a-z0-9+.-]*$/i).default("vaultly"),
  // Comma-separated exact origins, e.g. https://vaultly.example.com.
  // Development also has a small local-origin allowlist in server.ts.
  CORS_ALLOWED_ORIGINS: z.string().default(""),
}).superRefine((value, context) => {
  if (value.NODE_ENV === "production" && value.EMAIL_PROVIDER !== "resend") {
    context.addIssue({ code: "custom", path: ["EMAIL_PROVIDER"], message: "Production requires EMAIL_PROVIDER=resend" });
  }
  if (value.EMAIL_PROVIDER === "resend" && !value.RESEND_API_KEY) {
    context.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "RESEND_API_KEY is required when using Resend" });
  }
  if (value.NODE_ENV === "production" && !value.CORS_ALLOWED_ORIGINS.trim()) {
    context.addIssue({ code: "custom", path: ["CORS_ALLOWED_ORIGINS"], message: "Production requires an explicit CORS_ALLOWED_ORIGINS allowlist" });
  }
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
  throw new Error(`Invalid API environment:\n${details}`);
}

export const env = parsed.data;
