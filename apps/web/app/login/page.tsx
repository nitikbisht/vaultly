"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { Message } from "@/components/Message";
import { PasswordInput } from "@/components/PasswordInput";
import { authApi } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter(); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true); const form = new FormData(event.currentTarget);
    const result = await authApi.login({ email: String(form.get("email") || "").trim(), password: String(form.get("password") || "") });
    setBusy(false); if (result.error) setError(result.error); else router.replace("/dashboard");
  }
  return <AuthShell title="Welcome back" subtitle="Sign in to continue to your Vaultly account." footer={<>New to Vaultly? <Link href="/register">Create an account</Link></>}>
    <form className="auth-form" onSubmit={submit}>
      {error && <Message>{error}</Message>}
      <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" required /></label>
      <PasswordInput label="Account password" minLength={1} autoComplete="current-password" />
      <div className="form-row"><span></span><Link href="/forgot-password">Forgot password?</Link></div>
      <button className="primary-button full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  </AuthShell>;
}
