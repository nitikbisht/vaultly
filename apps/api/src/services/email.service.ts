import { Resend } from "resend";
import { env, isProduction } from "../config/env.js";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

async function send(to: string, subject: string, html: string): Promise<void> {
  if (!resend || !env.EMAIL_FROM) {
    if (isProduction) throw new Error("Email provider is not configured");
    console.info(`[DEV EMAIL] To: ${to}\nSubject: ${subject}\n${html}`);
    return;
  }
  const result = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html });
  if (result.error) throw new Error(`Email delivery failed: ${result.error.message}`);
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const url = `${env.WEB_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
  await send(to, "Verify your Vaultly email", `<p>Verify your email to finish setting up Vaultly.</p><p><a href="${url}">Verify email</a></p><p>This link expires in 30 minutes. If you did not create this account, ignore this message.</p>`);
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const url = `${env.WEB_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
  await send(to, "Reset your Vaultly account password", `<p>A password reset was requested for your Vaultly account.</p><p><a href="${url}">Reset password</a></p><p>This link expires in 15 minutes. If you did not request this, ignore this message.</p>`);
}
