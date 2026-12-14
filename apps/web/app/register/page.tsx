"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Message } from "@/components/Message";
import { PasswordInput } from "@/components/PasswordInput";
import { authApi } from "@/lib/auth";

export default function RegisterPage() {
  const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const result = await authApi.register({ name: String(form.get("name") || "").trim(), email: String(form.get("email") || "").trim(), password: String(form.get("password") || "") });
    setBusy(false);
    if (result.error) setError(result.error); else setSuccess("Your account has been created. Check your inbox for the verification link before signing in.");
  }
  return <AuthShell title="Create your account" subtitle="Start organizing your family's digital life." footer={<>Already have an account? <Link href="/login">Sign in</Link></>}>
    <form className="auth-form" onSubmit={submit}>
      {error && <Message>{error}</Message>}{success && <Message kind="success">{success}</Message>}
      <label className="field"><span>Full name</span><input name="name" type="text" autoComplete="name" minLength={2} maxLength={100} required /></label>
      <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" maxLength={320} required /></label>
      <PasswordInput />
      <button className="primary-button full" disabled={busy || !!success}>{busy ? "Creating account…" : "Create account"}</button>
      <p className="fine-print">By creating an account, you agree to use Vaultly responsibly. Never share your master password with anyone.</p>
    </form>
  </AuthShell>;
}
