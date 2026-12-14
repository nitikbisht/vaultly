"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { authApi } from "@/lib/auth";
import { Message } from "@/components/Message";

export function VerifyEmailAction({ token }: { token: string }) {
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading"); const [message, setMessage] = useState("Verifying your email…");
  useEffect(() => { let active = true; if (!token) { setStatus("error"); setMessage("Verification token is missing. Open the complete link from your email."); return; } authApi.verifyEmail(token).then(result => { if (!active) return; setStatus(result.error ? "error" : "success"); setMessage(result.error || "Email verified successfully. You can now sign in."); }); return () => { active = false; }; }, [token]);
  return <div className="auth-form"><Message kind={status === "success" ? "success" : "error"}>{message}</Message>{status === "success" && <Link className="primary-button full" href="/login">Continue to sign in</Link>}{status === "error" && <Link href="/login">Back to sign in</Link>}</div>;
}
