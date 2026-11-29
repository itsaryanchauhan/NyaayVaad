import { ArrowRight, Lock, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { NyaayVaadMark } from "@/components/brand/nyaayvaad-mark";
import { HeroStage } from "@/components/landing/hero-stage";
import { LandingNav } from "@/components/landing/landing-nav";
import { LegalTicker } from "@/components/landing/legal-ticker";
import { Reveal } from "@/components/landing/reveal";
import { SpotlightCard } from "@/components/landing/spotlight-card";
import { WorkflowShowcase } from "@/components/landing/workflow-showcase";

export default function HomePage() {
  return (
    <div className="landing-root">
      <LandingNav />

      <main>
        <HeroStage />

        <LegalTicker />

        <section className="stats-band" aria-label="System specifications">
          <div className="stats-band-inner">
            <div className="stats-cell">
              <strong className="stats-cell-num">04</strong>
              <span className="stats-cell-label">Persisted workflow stages</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">384</strong>
              <span className="stats-cell-label">BGE-small vector dimensions</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">HASH</strong>
              <span className="stats-cell-label">Explicit SHA-256 confirmation</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">PASS</strong>
              <span className="stats-cell-label">Independent claim verification</span>
            </div>
          </div>
        </section>

        <section id="workflow" className="landing-section">
          <Reveal>
            <div className="bp-section-bar">
              <span className="bp-notch-tab">01 // HOW A MATTER MOVES</span>
              <span className="bp-bar-rule" aria-hidden="true" />
              <span className="bp-bar-code">STATE MACHINE: 4 STAGES</span>
            </div>
            <div className="landing-section-header">
              <h2>Every transition is explicit, inspectable, and saved.</h2>
              <p>
                Instead of a black-box prompt that fabricates case names, NyaayVaad separates
                human-confirmed intake, vector retrieval, and claim verification into distinct
                persisted stages.
              </p>
            </div>
          </Reveal>
          <Reveal delayMs={90}>
            <WorkflowShowcase />
          </Reveal>
        </section>

        <section id="verification" className="pillars-band">
          <div className="landing-section" style={{ paddingBottom: "2.25rem" }}>
            <Reveal>
              <div className="bp-section-bar">
                <span className="bp-notch-tab">02 // VERIFICATION ARCHITECTURE</span>
                <span className="bp-bar-rule" aria-hidden="true" />
                <span className="bp-bar-code">TRUST BOUNDARIES</span>
              </div>
              <div className="landing-section-header" style={{ marginBottom: 0 }}>
                <h2>Built so every sentence answers to a source.</h2>
                <p>
                  Provider responses are untrusted until validated against your confirmed case
                  profile and the exact text stored in PostgreSQL.
                </p>
              </div>
            </Reveal>
          </div>
          <div className="landing-section" style={{ paddingTop: 0 }}>
            <div className="pillars-grid">
              <Reveal delayMs={40}>
                <SpotlightCard className="pillar-card">
                  <div className="pillar-top">
                    <div className="pillar-icon">
                      <Lock size={17} aria-hidden="true" />
                    </div>
                    <span className="pillar-roman">SPEC // 01</span>
                  </div>
                  <h3>Hash-gated intake</h3>
                  <p>
                    Case details remain editable in chat until you confirm the exact profile hash.
                    Later factual edits reopen intake and clearly flag earlier reports as stale.
                  </p>
                  <span className="pillar-meta">CaseProfile · SHA-256 gate</span>
                </SpotlightCard>
              </Reveal>
              <Reveal delayMs={120}>
                <SpotlightCard className="pillar-card">
                  <div className="pillar-top">
                    <div className="pillar-icon">
                      <Scale size={17} aria-hidden="true" />
                    </div>
                    <span className="pillar-roman">SPEC // 02</span>
                  </div>
                  <h3>Local BGE &amp; primary law</h3>
                  <p>
                    Queries are embedded locally with BGE-small and matched against public judgments
                    and statutory sections, preserving exact chunk boundaries and canonical URLs.
                  </p>
                  <span className="pillar-meta">pgvector(384) · Whole-chunk spans</span>
                </SpotlightCard>
              </Reveal>
              <Reveal delayMs={200}>
                <SpotlightCard className="pillar-card">
                  <div className="pillar-top">
                    <div className="pillar-icon">
                      <ShieldCheck size={17} aria-hidden="true" />
                    </div>
                    <span className="pillar-roman">SPEC // 03</span>
                  </div>
                  <h3>Independent verifier pass</h3>
                  <p>
                    Every generated claim undergoes reference validation, exact quote substring
                    matching, and a separate semantic verification request before PDF rendering.
                  </p>
                  <span className="pillar-meta">SUPPORTED claims only · PDFKit</span>
                </SpotlightCard>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="architecture" className="landing-closing-band">
          <div className="landing-closing">
            <Reveal>
              <div>
                <div className="bp-notch-tab" style={{ marginBottom: "0.95rem" }}>
                  03 // BEGIN A PRIVATE CASE
                </div>
                <h2>Organise your facts before you consult counsel.</h2>
                <p>
                  NyaayVaad provides legal information and research assistance. It is not a court,
                  legal determination, or substitute for professional representation.
                </p>
              </div>
            </Reveal>
            <Reveal delayMs={90}>
              <div className="hero-actions">
                <Link className="primary-button" href="/signup">
                  <span>Create an account</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <Link className="secondary-button" href="/login">
                  Sign in
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <span className="wordmark" style={{ fontSize: "1.08rem" }}>
            <NyaayVaadMark size={20} />
            <span>NyaayVaad</span>
          </span>
          <span className="landing-footer-rule" aria-hidden="true" />
          <span className="landing-footer-meta">
            PRIVATE CASE WORKSPACE // RESEARCH ASSISTANCE, NOT LEGAL ADVICE
          </span>
        </div>
      </footer>
    </div>
  );
}
