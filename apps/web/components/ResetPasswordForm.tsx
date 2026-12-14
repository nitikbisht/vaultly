"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { authApi } from "@/lib/auth";
import { Message } from "@/components/Message";
import { PasswordInput } from "@/components/PasswordInput";

export function ResetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState(""); const [success, setSuccess] = useState(false); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(""); const form = new FormData(event.currentTarget); const password = String(form.get("password") || ""); const confirm = String(form.get("confirmPassword") || ""); if (password !== confirm) { setError("Passwords do not match."); return; } setBusy(true); const result = await authApi.resetPassword(token, password); setBusy(false); if (result.error) setError(result.error); else setSuccess(true); }
  if (!token) return <><Message>Reset token is missing. Open the complete link from your email.</Message><Link href="/forgot-password">Request another reset link</Link></>;
  if (success) return <><Message kind="success">Password updated. You can now sign in with your new password.</Message><Link className="primary-button full" href="/login">Go to sign in</Link></>;
  return <form className="auth-form" onSubmit={submit}>{error && <Message>{error}</Message>}<PasswordInput /><PasswordInput name="confirmPassword" label="Confirm new password" /><button className="primary-button full" disabled={busy}>{busy ? "Updating…" : "Update password"}</button></form>;
}
