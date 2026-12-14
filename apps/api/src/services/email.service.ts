import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { env } from "../config/env.js";

export interface EmailService {
  sendVerificationEmail(email: string, token: string): Promise<void>;
  sendPasswordResetEmail(email: string, token: string): Promise<void>;
}

type MailMessage = { to: string; subject: string; text: string };

class FileEmailService implements EmailService {
  private async save(message: MailMessage): Promise<void> {
    const directory = resolve(process.cwd(), ".local-mailbox");
    await mkdir(directory, { recursive: true });
    const filename = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}.json`;
    await writeFile(resolve(directory, filename), JSON.stringify({ ...message, createdAt: new Date().toISOString() }, null, 2), { flag: "wx", mode: 0o600 });
  }

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    await this.save({
      to: email,
      subject: "Verify your Vaultly account",
      text: `Use this one-time verification token in Vaultly:\n\n${token}\n\nThis token expires in 24 hours.`
    });
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    await this.save({
      to: email,
      subject: "Reset your Vaultly account password",
      text: `Use this one-time password reset token in Vaultly:\n\n${token}\n\nThis token expires in 30 minutes.`
    });
  }
}

class ResendEmailService implements EmailService {
  private async send(message: MailMessage): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text })
    });
    if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
  }

  sendVerificationEmail(email: string, token: string): Promise<void> {
    return this.send({ to: email, subject: "Verify your Vaultly account", text: `Your one-time verification token is:\n\n${token}\n\nIt expires in 24 hours.` });
  }

  sendPasswordResetEmail(email: string, token: string): Promise<void> {
    return this.send({ to: email, subject: "Reset your Vaultly account password", text: `Your one-time password reset token is:\n\n${token}\n\nIt expires in 30 minutes.` });
  }
}

export function createEmailService(): EmailService {
  return env.EMAIL_PROVIDER === "resend" ? new ResendEmailService() : new FileEmailService();
}
