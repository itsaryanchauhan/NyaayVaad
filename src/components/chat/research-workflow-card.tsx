"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ResearchViewClient } from "@/components/research/research-panel";
import type { CaseStatusValue } from "@/repositories/contracts";

export function ResearchWorkflowCard({ caseId, caseStatus, initialResearch, onChange, onStatusChange, onInspect }: {
  caseId: string;
  caseStatus: CaseStatusValue;
  initialResearch?: ResearchViewClient | null;
  onChange(view: ResearchViewClient | null): void;
  onStatusChange(status: CaseStatusValue): void;
  onInspect(): void;
}) {
  const [view, setView] = useState(initialResearch ?? null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/cases/${caseId}/research`, { cache: "no-store" });
    const body = await response.json() as { data?: ResearchViewClient | null; error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? "Research status could not be loaded.");
    if (!active.current) return;
    const next = body.data ?? null;
    setView(next); onChange(next);
    if (next?.job.status === "RUNNING") onStatusChange("RESEARCHING");
    if (next?.job.status === "COMPLETED") onStatusChange("RESEARCH_COMPLETE");
    if (next?.job.status === "FAILED") onStatusChange("RESEARCH_FAILED");
  }, [caseId, onChange, onStatusChange]);
  useEffect(() => {
    if (!view || (view.job.status !== "PENDING" && view.job.status !== "RUNNING")) return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3_000);
    return () => window.clearInterval(timer);
  }, [refresh, view]);
  async function trigger(retry = false) {
    if (pending) return;
    setPending(true); setError(undefined);
    try {
      const response = await fetch(`/api/cases/${caseId}/research${retry ? "/retry" : ""}`, { method: "POST" });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Research could not be started.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Research could not be started."); }
    finally { setPending(false); }
  }
  const job = view?.job;
  const result = view?.result;
  if (!view && caseStatus !== "READY_FOR_RESEARCH") return null;
  return (
    <aside className="workflow-card" aria-label="Legal research workflow">
      <p className="section-label">Legal research</p>
      <h3>{job?.status === "COMPLETED" ? "Research evidence is ready" : "Find similar public judgments"}</h3>
      {!job ? <p>Search the available Indian judgment corpus using the case details you confirmed.</p> : null}
      {job?.status === "PENDING" ? <p role="status">Research is queued and waiting to start.</p> : null}
      {job?.status === "RUNNING" ? <p role="status">Researching judgments: {humanStage(job.stage)}.</p> : null}
      {job?.status === "FAILED" ? <p className="inline-error">{job.errorMessage ?? "Research stopped before completion."}</p> : null}
      {result ? <>
        <p>Found {result.candidateDocumentCount} candidate judgments, selected {result.selectedDocumentCount}, and preserved {result.evidenceCount} evidence passages from {result.queryCount} searches.</p>
        <button className="text-button" type="button" onClick={onInspect}>Review research details</button>
      </> : null}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}
      {!job || job.status === "PENDING" ? <button className="primary-button" disabled={pending} onClick={() => void trigger()}>{pending ? "Starting…" : job ? "Resume research" : "Start legal research"}</button> : null}
      {job?.status === "FAILED" ? <button className="primary-button" disabled={pending} onClick={() => void trigger(true)}>{pending ? "Retrying…" : "Retry research"}</button> : null}
    </aside>
  );
}

function humanStage(stage: string) { return stage.toLowerCase().replaceAll("_", " "); }
