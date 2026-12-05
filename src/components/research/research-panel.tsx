"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { CaseStatusValue, ResearchView } from "@/repositories/contracts";

export type ResearchViewClient = Omit<ResearchView, "job" | "result"> & {
  job: Omit<ResearchView["job"], "createdAt" | "updatedAt" | "startedAt" | "completedAt" | "leaseExpiresAt"> & {
    createdAt: string;
    updatedAt: string;
    startedAt: string | null;
    completedAt: string | null;
    leaseExpiresAt: string | null;
  };
  result: null | Omit<NonNullable<ResearchView["result"]>, "completedAt" | "documents"> & {
    completedAt: string;
    documents: Array<Omit<NonNullable<ResearchView["result"]>["documents"][number], "decisionDate"> & {
      decisionDate: string | null;
    }>;
  };
};

interface ResearchPanelProps {
  caseId: string;
  caseStatus: CaseStatusValue;
  initialResearch?: ResearchViewClient | null;
  onStatusChange(status: CaseStatusValue): void;
  onEvidenceAvailabilityChange?(available: boolean): void;
  onChange?(view: ResearchViewClient | null): void;
  readOnly?: boolean;
}

interface ApiBody {
  data?: ResearchViewClient | ResearchViewClient["job"] | null;
  error?: { message?: string };
}

export function ResearchPanel({
  caseId,
  caseStatus,
  initialResearch = null,
  onStatusChange,
  onEvidenceAvailabilityChange,
  onChange,
  readOnly = false,
}: ResearchPanelProps) {
  const [localResearch, setResearch] = useState(initialResearch);
  const research = readOnly ? initialResearch : localResearch;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/cases/${caseId}/research`, { cache: "no-store" });
    const body = (await response.json()) as ApiBody;
    if (!response.ok) throw new Error(body.error?.message ?? "Research status could not be loaded.");
    const next = (body.data as ResearchViewClient | null) ?? null;
    if (!active.current) return;
    setResearch(next);
    onChange?.(next);
    onEvidenceAvailabilityChange?.((next?.result?.evidenceCount ?? 0) > 0);
    const status = next?.job.status;
    if (status === "RUNNING") onStatusChange("RESEARCHING");
    if (status === "COMPLETED") onStatusChange("RESEARCH_COMPLETE");
    if (status === "FAILED") onStatusChange("RESEARCH_FAILED");
  }, [caseId, onChange, onEvidenceAvailabilityChange, onStatusChange]);

  useEffect(() => {
    if (readOnly || (research?.job.status !== "PENDING" && research?.job.status !== "RUNNING")) return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3_000);
    return () => window.clearInterval(timer);
  }, [readOnly, refresh, research?.job.status]);

  async function begin(retry = false) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(
        `/api/cases/${caseId}/research${retry ? "/retry" : ""}`,
        { method: "POST" },
      );
      const body = (await response.json()) as ApiBody;
      if (!response.ok) throw new Error(body.error?.message ?? "Research could not be started.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Research could not be started.");
    } finally {
      setPending(false);
    }
  }

  const jobStatus = research?.job.status;
  const hasEvidence = (research?.result?.evidenceCount ?? 0) > 0;
  const canStart = !research && caseStatus === "READY_FOR_RESEARCH";

  return (
    <section className="research-panel" aria-label="Legal research">
      <p className="section-label">Legal research</p>
      <h2>{jobStatus === "COMPLETED"
        ? hasEvidence ? "Evidence corpus ready" : "No evidence available"
        : "Judgment retrieval"}</h2>
      {!research ? (
        <p>
          {canStart
            ? "Search public Indian judgments and preserve relevant source passages for the next milestone."
            : "Complete the case intake before beginning research."}
        </p>
      ) : null}
      {jobStatus === "PENDING" ? <p>Research is queued. You can safely resume it if the trigger was interrupted.</p> : null}
      {jobStatus === "RUNNING" ? <p>Researching public judgments — {research?.job.stage.toLocaleLowerCase().replaceAll("_", " ")}.</p> : null}
      {jobStatus === "FAILED" ? (
        <p className="research-failure">{research?.job.errorMessage ?? "Research stopped before completion."}</p>
      ) : null}
      {research?.result ? (
        <div className="research-result">
          <dl>
            <div><dt>Queries</dt><dd>{research.result.queryCount}</dd></div>
            <div><dt>Candidates</dt><dd>{research.result.candidateDocumentCount}</dd></div>
            <div><dt>Selected</dt><dd>{research.result.selectedDocumentCount}</dd></div>
            <div><dt>Evidence passages</dt><dd>{research.result.evidenceCount}</dd></div>
          </dl>
          {research.result.documents.length > 0 ? (
            <ul>
              {research.result.documents.map((document) => (
                <li key={document.documentId}>
                  <a href={document.canonicalUrl} target="_blank" rel="noreferrer">{document.title}</a>
                  <span>{document.citation ?? document.court ?? "Indian Kanoon"}</span>
                </li>
              ))}
            </ul>
          ) : <p>No public embedded judgments were available for this research run. Load the corpus and retry research.</p>}
          {hasEvidence ? (
            <p className="research-next">This persisted evidence can now be used to generate a citation-verified report.</p>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}
      {!readOnly && (canStart || jobStatus === "PENDING") ? (
        <button className="primary-button" disabled={pending} onClick={() => void begin()}>
          {pending ? "Starting…" : jobStatus === "PENDING" ? "Resume research" : "Begin research"}
        </button>
      ) : null}
      {!readOnly && jobStatus === "FAILED" ? (
        <button className="primary-button" disabled={pending} onClick={() => void begin(true)}>
          {pending ? "Retrying…" : "Retry research"}
        </button>
      ) : null}
    </section>
  );
}
