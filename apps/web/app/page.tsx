import Link from "next/link";

export default function HomePage() {
  return <main className="home-page">
    <nav className="top-nav"><Link className="brand" href="/">vaultly<span>.</span></Link><div><Link href="/login">Sign in</Link><Link className="button-link" href="/register">Create account</Link></div></nav>
    <section className="hero">
      <div className="eyebrow">A CALMER WAY TO MANAGE FAMILY ACCESS</div>
      <h1>Everything important.<br /><em>In one private place.</em></h1>
      <p>Keep your family's digital life organized with a dedicated place for the accounts you use every day.</p>
      <div className="hero-actions"><Link className="primary-button" href="/register">Get started</Link><Link className="secondary-button" href="/login">I already have an account</Link></div>
      <div className="hero-footnote">Account authentication is ready. Vault encryption must be independently reviewed before storing real credentials.</div>
    </section>
  </main>;
}
