"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Message } from "@/components/Message";
import { authApi } from "@/lib/auth";

export default function ForgotPasswordPage() {
  const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(""); setBusy(true); const email = String(new FormData(event.currentTarget).get("email") || "").trim(); const result = await authApi.requestPasswordReset(email); setBusy(false); if (result.error) setError(result.error); else setSuccess("If an account exists for that email, password reset instructions will be sent."); }
  return <AuthShell title="Reset your password" subtitle="We'll send instructions if an account matches that email." footer={<Link href="/login">Back to sign in</Link>}>
    <form className="auth-form" onSubmit={submit}>{error && <Message>{error}</Message>}{success && <Message kind="success">{success}</Message>}
      <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" required /></label>
      <button className="primary-button full" disabled={busy}>{busy ? "Sending…" : "Send reset instructions"}</button>
    </form>
  </AuthShell>;
}
