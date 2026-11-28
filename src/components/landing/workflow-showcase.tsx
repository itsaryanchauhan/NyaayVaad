"use client";

import { CheckCircle2, FileCheck2, FileSearch, MessageSquareText, Scale } from "lucide-react";
import { useState } from "react";

interface StageSpec {
  id: string;
  step: string;
  title: string;
  summary: string;
  barLabel: string;
  statusText: string;
  calloutLabel: string;
  calloutText: string;
  fields?: Array<{ label: string; value: string }>;
  evidence?: Array<{ title: string; source: string; badge: string }>;
}

const stages: StageSpec[] = [
  {
    id: "intake",
    step: "01",
    title: "Guided intake & private documents",
    summary: "Describe the dispute in plain language and attach PDF, DOCX, or TXT records for server-side text extraction.",
    barLabel: "Case workspace · Intake",
    statusText: "Profile building",
    calloutLabel: "Assistant follow-up",
    calloutText:
      "You mentioned an unregistered five-year commercial lease from November 2008 and a written notice in January 2014. Was monthly rent paid after October 2013, and how was the termination notice acknowledged?",
    fields: [
      { label: "Attached record", value: "Lease_Agreement_2008.pdf (extracted locally)" },
      { label: "Retention boundary", value: "Binary discarded · Not added to shared corpus" },
    ],
  },
  {
    id: "confirm",
    step: "02",
    title: "Hash-locked case confirmation",
    summary: "Review the four structured profile fields and explicitly confirm the exact profile hash before any research starts.",
    barLabel: "CaseProfile · Hash locked",
    statusText: "READY_FOR_RESEARCH",
    calloutLabel: "Confirmation gate",
    calloutText:
      "Only an explicit confirmation of the currently displayed CaseProfile hash transitions the matter to research. Material edits later reopen intake while keeping earlier versions intact.",
    fields: [
      { label: "Issue", value: "Lease renewal dispute & recovery of commercial possession" },
      { label: "Jurisdiction", value: "New Delhi (commercial tenancy)" },
      { label: "Facts", value: "Unregistered 5-yr lease (Rs 8,000/mo), holdover rent accepted, written notice served" },
      { label: "Desired outcome", value: "Research on lawful termination & possession remedies" },
    ],
  },
  {
    id: "retrieval",
    step: "03",
    title: "BGE vector & primary-law retrieval",
    summary: "Generates targeted legal queries, embeds with BGE-small, and retrieves public judgments alongside statutory sections.",
    barLabel: "PostgreSQL pgvector · 384-dim BGE",
    statusText: "RESEARCH_COMPLETE",
    calloutLabel: "Deterministic evidence snapshot",
    calloutText:
      "Whole chunks are selected with per-document diversity caps and snapshotted into ReportAttemptEvidence (E1…En). Generation never invents URLs or reruns search.",
    evidence: [
      { title: "Transfer of Property Act, 1882 — Section 106", source: "Primary statutory text · Chunk E1", badge: "STATUTE" },
      { title: "Registration Act, 1908 — Section 49", source: "Primary statutory text · Chunk E2", badge: "STATUTE" },
      { title: "Ishpinder Kochhar v. Union of India", source: "Delhi High Court · Passage E3", badge: "PRECEDENT" },
    ],
  },
  {
    id: "report",
    step: "04",
    title: "Independent claim verification & PDF",
    summary: "Drafts structured sections, verifies every quote and claim in an isolated pass, and renders an authenticated PDF.",
    barLabel: "LegalReport v1 · Verified",
    statusText: "REPORT_COMPLETE",
    calloutLabel: "Zero-unverified-claim policy",
    calloutText:
      "Every claim must trace to the attempt snapshot, pass exact quote substring validation, and receive a SUPPORTED verdict from a separate verifier request before publication.",
    evidence: [
      { title: "Case overview & legal issues", source: "All claims bound to E1–E6 · 0 unsupported claims", badge: "SUPPORTED" },
      { title: "Application to confirmed facts", source: "Distinguishes confirmed facts from open questions", badge: "SUPPORTED" },
      { title: "Authenticated PDF brief", source: "Deterministic PDFKit · Noto Sans Latin & Devanagari", badge: "PDF READY" },
    ],
  },
];

const stageIcons = [MessageSquareText, CheckCircle2, FileSearch, FileCheck2];

export function WorkflowShowcase() {
  const [activeId, setActiveId] = useState(stages[0]!.id);
  const currentIndex = Math.max(0, stages.findIndex((item) => item.id === activeId));
  const current = stages[currentIndex] ?? stages[0]!;
  const ActiveIcon = stageIcons[currentIndex] ?? Scale;

  return (
    <div className="showcase-grid">
      <div className="showcase-tabs" role="tablist" aria-label="NyaayVaad workflow stages">
        {stages.map((stage) => {
          const isActive = stage.id === current.id;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`showcase-tab ${isActive ? "is-active" : ""}`}
              onClick={() => setActiveId(stage.id)}
            >
              <div className="showcase-tab-top">
                <span className="showcase-step-num">STAGE // {stage.step}</span>
                {isActive ? <span className="showcase-live-dot" aria-hidden="true" /> : null}
              </div>
              <h3>{stage.title}</h3>
              <p>{stage.summary}</p>
            </button>
          );
        })}
      </div>

      <div className="showcase-stage" role="tabpanel" aria-label={current.title}>
        <div className="showcase-stage-bar">
          <span className="showcase-stage-title">
            <ActiveIcon size={15} strokeWidth={2} />
            {current.barLabel}
          </span>
          <span className="showcase-badge">{current.statusText}</span>
        </div>
        <div className="showcase-progress-line" aria-hidden="true">
          <span style={{ width: `${((currentIndex + 1) / stages.length) * 100}%` }} />
        </div>
        <div className="showcase-stage-body" key={current.id}>
          <div className="showcase-callout">
            <div className="showcase-callout-label">{current.calloutLabel}</div>
            <p className="showcase-callout-copy">{current.calloutText}</p>
          </div>

          {current.fields ? (
            <div className="showcase-kv-grid">
              {current.fields.map((field) => (
                <div className="showcase-kv" key={field.label}>
                  <span>{field.label}</span>
                  <p>{field.value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {current.evidence ? (
            <div className="showcase-evidence-list">
              {current.evidence.map((item) => (
                <div className="showcase-evidence-item" key={item.title}>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.source}</span>
                  </div>
                  <span className="showcase-badge">{item.badge}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
