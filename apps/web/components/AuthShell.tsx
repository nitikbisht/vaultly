import Link from "next/link";
import type { ReactNode } from "react";

export function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode;
}) {
  return <main className="auth-page">
    <Link className="brand" href="/">vaultly<span>.</span></Link>
    <section className="auth-card">
      <div className="eyebrow">YOUR FAMILY, IN SAFE HANDS</div>
      <h1>{title}</h1>
      <p className="muted">{subtitle}</p>
      {children}
      {footer && <div className="auth-footer">{footer}</div>}
    </section>
    <p className="legal-note">Vaultly keeps account authentication separate from your vault encryption.</p>
  </main>;
}
