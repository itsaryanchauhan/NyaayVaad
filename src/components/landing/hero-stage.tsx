"use client";

import { ArrowRight, FileCheck2, Lock, Move3d, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  LegalConstellationCanvas,
  type LowFiRenderMode,
} from "@/components/landing/legal-constellation-canvas";

const renderModes: Array<{ id: LowFiRenderMode; label: string }> = [
  { id: "ascii", label: "ASCII MATRIX" },
  { id: "dither", label: "DITHER BITMAP" },
  { id: "wireframe", label: "3D WIREFRAME" },
];

export function HeroStage() {
  const [mode, setMode] = useState<LowFiRenderMode>("ascii");

  return (
    <section className="hero-stage">
      <div className="bp-hatch-gutter bp-hatch-left" aria-hidden="true" />
      <div className="bp-hatch-gutter bp-hatch-right" aria-hidden="true" />
      <LegalConstellationCanvas variant="hero" mode={mode} />
      <div className="hero-vignette" aria-hidden="true" />

      <div className="hero-inner">
        <div className="hero-copy">
          <div className="bp-notch-tag hero-enter hero-enter-1">
            <Scale size={12} aria-hidden="true" />
            <span>FIG 01 // LEGAL INTAKE &amp; VERIFIED RESEARCH</span>
          </div>

          <h1 className="hero-enter hero-enter-2">
            Turn a difficult situation into a <em>cited</em> case record.
          </h1>

          <p className="hero-lead hero-enter hero-enter-3">
            NyaayVaad structures your chronology through focused intake, retrieves primary
            Indian statutes and judgments, and checks every report claim against persisted
            source passages—without pretending to replace a lawyer.
          </p>

          <div className="hero-actions hero-enter hero-enter-4">
            <Link className="hero-primary-btn" href="/signup">
              <span>Create an account</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link className="hero-secondary-btn" href="/login">
              Continue a case
            </Link>
          </div>

          <div className="hero-footnote hero-enter hero-enter-5">
            <span>
              <Lock size={13} aria-hidden="true" />
              Owner-scoped cases &amp; uploads
            </span>
            <span>
              <ShieldCheck size={13} aria-hidden="true" />
              Independent claim verification
            </span>
            <span>
              <FileCheck2 size={13} aria-hidden="true" />
              Versioned reports &amp; PDF export
            </span>
          </div>
        </div>

        <div className="hero-visual-slot" aria-label="What NyaayVaad organises">
          <div className="hero-orbit-hud">
            <div className="hero-hud-bar">
              <span className="hero-hud-hint">
                <Move3d size={13} aria-hidden="true" />
                <span>3D SCALES // DRAG TO ROTATE</span>
              </span>
              <div className="hero-mode-switch" role="group" aria-label="Render mode">
                {renderModes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={mode === item.id ? "is-active" : ""}
                    onClick={() => setMode(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="hero-schema-strip">
              <div>
                <span>01 / ISSUE</span>
                <strong>Dispute</strong>
              </div>
              <div>
                <span>02 / FORUM</span>
                <strong>Jurisdiction</strong>
              </div>
              <div>
                <span>03 / RECORD</span>
                <strong>Facts</strong>
              </div>
              <div>
                <span>04 / RELIEF</span>
                <strong>Outcome</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
