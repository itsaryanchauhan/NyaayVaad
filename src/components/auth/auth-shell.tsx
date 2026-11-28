import Link from "next/link";
import type { ReactNode } from "react";

import { NyaayVaadMark } from "@/components/brand/nyaayvaad-mark";
import { LegalConstellationCanvas } from "@/components/landing/legal-constellation-canvas";

export function AuthShell({
  children,
  asideTitle,
  asideBody,
}: {
  children: ReactNode;
  asideTitle: string;
  asideBody: string;
}) {
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <LegalConstellationCanvas variant="ambient" mode="dither" />
        <div className="auth-aside-vignette" aria-hidden="true" />
        <Link className="wordmark" href="/" style={{ position: "relative", zIndex: 2 }}>
          <NyaayVaadMark size={24} />
          <span>NyaayVaad</span>
        </Link>
        <div className="auth-aside-content">
          <div className="bp-notch-tag" style={{ marginBottom: "1rem" }}>
            <span>PRIVATE CASE LEDGER</span>
          </div>
          <h2>{asideTitle}</h2>
          <p>{asideBody}</p>
        </div>
        <div className="auth-aside-notes">
          <span>OWNER-SCOPED AUTH // SUPABASE SESSION</span>
          <span>Research assistance only — not a substitute for legal representation.</span>
        </div>
      </aside>

      <div className="auth-main">
        <section className="auth-card">
          <div className="auth-card-top">
            <Link className="wordmark" href="/">
              <NyaayVaadMark size={22} />
              <span>NyaayVaad</span>
            </Link>
            <span className="mono auth-card-code">SYS // AUTH</span>
          </div>
          {children}
        </section>
      </div>
    </main>
  );
}
