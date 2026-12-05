import { getOptionalUser } from "@/lib/auth/user";
import { ArrowRight, Lock, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { NyaayVaadMark } from "@/components/brand/nyaayvaad-mark";
import { HeroStage } from "@/components/landing/hero-stage";
import { LandingNav } from "@/components/landing/landing-nav";
import { LegalTicker } from "@/components/landing/legal-ticker";
import { Reveal } from "@/components/landing/reveal";
import { SpotlightCard } from "@/components/landing/spotlight-card";
import { SourceJourney } from "@/components/landing/source-journey";
import { WorkflowShowcase } from "@/components/landing/workflow-showcase";

export default async function HomePage() {
  const signedIn = Boolean(await getOptionalUser());
  return (
    <div className="landing-root">
      <LandingNav signedIn={signedIn} />

      <main>
        <HeroStage signedIn={signedIn} />

        <LegalTicker />

        <section className="research-scope-note" aria-label="Research coverage">
          <strong>Research preview</strong>
          <p>Searches use a focused collection of Indian legal sources, which may not cover
            every issue or the latest legal developments. A report identifies supported findings
            and gaps; it does not guarantee an outcome.</p>
        </section>

        <section className="stats-band" aria-label="What your case workspace includes">
          <div className="stats-band-inner">
            <div className="stats-cell">
              <strong className="stats-cell-num">04</strong>
              <span className="stats-cell-label">Steps from facts to report</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">Cited</strong>
              <span className="stats-cell-label">Sources you can inspect</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">Review</strong>
              <span className="stats-cell-label">Confirm facts before research</span>
            </div>
            <div className="stats-cell">
              <strong className="stats-cell-num">PDF</strong>
              <span className="stats-cell-label">Download your research report</span>
            </div>
          </div>
        </section>

        <section id="workflow" className="landing-section">
          <Reveal>
            <div className="bp-section-bar">
              <span className="bp-notch-tab">How it works</span>
              <span className="bp-bar-rule" aria-hidden="true" />
              <span className="bp-bar-code">FACTS · SOURCES · REPORT</span>
            </div>
            <div className="landing-section-header">
              <h2>A clear path from your account of events to a research report.</h2>
              <p>
                Describe what happened in your own words. Review the facts we capture, explore relevant
                sources from the available Indian legal collection, and keep a cited report
                to discuss with a lawyer.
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
                <span className="bp-notch-tab">Research you can inspect</span>
                <span className="bp-bar-rule" aria-hidden="true" />
                <span className="bp-bar-code">SOURCES YOU CAN OPEN</span>
              </div>
              <div className="landing-section-header" style={{ marginBottom: 0 }}>
                <h2>Follow the reasoning back to its sources.</h2>
                <p>
                  Report claims are checked against your confirmed facts and saved source passages.
                  Automated checks can still miss errors: inspect the citations and discuss
                  important decisions with a qualified lawyer.
                </p>
              </div>
            </Reveal>
          </div>
          <div className="landing-section" style={{ paddingTop: 0 }}>
            <SourceJourney />
            <div className="pillars-grid">
              <Reveal delayMs={40}>
                <SpotlightCard className="pillar-card">
                  <div className="pillar-top">
                    <div className="pillar-icon">
                      <Lock size={17} aria-hidden="true" />
                    </div>
                    <span className="pillar-roman">SPEC // 01</span>
                  </div>
                  <h3>Facts you review first</h3>
                  <p>
                    Correct the case details in conversation before confirming them. If the facts
                    change later, earlier reports are flagged so you can refresh the research.
                  </p>
                  <span className="pillar-meta">Your facts, confirmed by you</span>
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
                  <h3>Judgments and statutory provisions</h3>
                  <p>
                    Explore matching passages from the available collection of Indian judgments
                    and statutory provisions. Open the source to read it in context.
                  </p>
                  <span className="pillar-meta">Saved passages · Original source links</span>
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
                  <h3>A report you can inspect</h3>
                  <p>
                    Generated claims undergo separate support checks before publication. Read the
                    limitations alongside the analysis, then download the report with its citations.
                  </p>
                  <span className="pillar-meta">Cited analysis · Version history · PDF</span>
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
                  Begin your case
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
                <Link className="primary-button" href={signedIn ? "/dashboard" : "/signup"}>
                  <span>{signedIn ? "Open workspace" : "Create an account"}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
                {!signedIn && <Link className="secondary-button" href="/login">Sign in</Link>}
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
            Private case research. Legal information, not legal advice.
          </span>
        </div>
      </footer>
    </div>
  );
}
