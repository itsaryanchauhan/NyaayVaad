import Link from "next/link";

export default function HomePage() {
  return (
    <main className="landing">
      <nav className="landing-nav"><span className="wordmark">NyaayVaad</span><Link href="/login">Sign in</Link></nav>
      <section className="landing-copy">
        <p className="section-label">Legal intake, made legible</p>
        <h1>Turn a difficult situation into a clear case record.</h1>
        <p>NyaayVaad asks focused questions, keeps the conversation saved, and shows what it understands—without pretending to replace a lawyer.</p>
        <div className="landing-actions"><Link className="primary-button" href="/signup">Create an account</Link><Link className="secondary-link" href="/login">Continue a case</Link></div>
      </section>
      <aside className="landing-ledger" aria-label="What NyaayVaad organises">
        <span>Issue</span><strong>What happened</strong>
        <span>Jurisdiction</span><strong>Where it happened</strong>
        <span>Facts</span><strong>The useful chronology</strong>
        <span>Outcome</span><strong>What you want to achieve</strong>
      </aside>
    </main>
  );
}
