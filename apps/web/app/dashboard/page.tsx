"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authApi, type AuthUser } from "@/lib/auth";
import { Message } from "@/components/Message";

export default function DashboardPage() {
  const router = useRouter(); const [user, setUser] = useState<AuthUser | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { let active = true; authApi.me().then(result => { if (!active) return; if (result.error) router.replace("/login"); else setUser((result.data as { user: AuthUser }).user); }); return () => { active = false; }; }, [router]);
  async function logout() { setBusy(true); const result = await authApi.logout(); setBusy(false); if (result.error) setError(result.error); else router.replace("/login"); }
  if (!user) return <main className="dashboard-page"><div className="loading">Loading your account…</div></main>;
  return <main className="dashboard-page"><header className="dashboard-nav"><a className="brand" href="/">vaultly<span>.</span></a><button className="text-button" onClick={logout} disabled={busy}>{busy ? "Signing out…" : "Sign out"}</button></header>
    <section className="dashboard-content"><div className="eyebrow">ACCOUNT OVERVIEW</div><h1>Hello, {user.name.split(" ")[0]}.</h1><p className="muted">You're signed in to Vaultly.</p>{error && <Message>{error}</Message>}
      <div className="account-panel"><div><span className="panel-label">ACCOUNT EMAIL</span><strong>{user.email}</strong></div><div><span className="panel-label">EMAIL STATUS</span><strong>{user.emailVerifiedAt ? "Verified" : "Not verified"}</strong></div></div>
      <div className="notice-panel"><strong>Your account is ready.</strong><p>The secure vault, family sharing, and encrypted credential storage are the next modules. Do not enter real passwords or banking credentials until Vaultly's encryption protocol has passed independent security review.</p></div>
    </section>
  </main>;
}
