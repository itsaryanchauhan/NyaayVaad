"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ReportViewClient } from "@/components/reports/report-panel";
import { humanReportStage } from "@/components/reports/report-stage";
import type { CaseStatusValue } from "@/repositories/contracts";

export function ReportWorkflowCard({ caseId, caseStatus, hasEvidence, initialReport, onChange, onStatusChange, onInspect }: {
  caseId: string; caseStatus: CaseStatusValue; hasEvidence: boolean; initialReport: ReportViewClient;
  onChange(view: ReportViewClient): void; onStatusChange(status: CaseStatusValue): void; onInspect(): void;
}) {
  const [view, setView] = useState(initialReport);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/cases/${caseId}/report`, { cache: "no-store" });
    const body = await response.json() as { data?: ReportViewClient; error?: { message?: string } };
    if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Report status could not be loaded.");
    if (!active.current) return;
    setView(body.data); onChange(body.data);
    if (body.data.job?.status === "RUNNING") onStatusChange("GENERATING_REPORT");
    if (body.data.job?.status === "COMPLETED") onStatusChange("REPORT_COMPLETE");
    if (body.data.job?.status === "FAILED") onStatusChange("REPORT_FAILED");
  }, [caseId, onChange, onStatusChange]);
  useEffect(() => {
    if (view.job?.status !== "PENDING" && view.job?.status !== "RUNNING") return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3_000);
    return () => window.clearInterval(timer);
  }, [refresh, view.job?.status]);
  async function trigger(action: "start" | "retry" | "recover" | "regenerate") {
    if (pending) return;
    setPending(true); setError(undefined);
    try {
      const suffix = action === "start" ? "" : `/${action}`;
      const response = await fetch(`/api/cases/${caseId}/report${suffix}`, { method: "POST" });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Report generation could not be started.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Report generation could not be started."); }
    finally { setPending(false); }
  }
  const job = view.job;
  const ready = !job && caseStatus === "RESEARCH_COMPLETE" && hasEvidence;
  if (!job && !view.latestReport && !ready) return null;
  return <aside className="workflow-card" aria-label="Report workflow">
    <p className="section-label">Final report</p>
    <h3>{view.latestReport ? `${view.latestReport.stale ? "Earlier" : "Verified"} report v${view.latestReport.version}` : "Create a citation-checked report"}</h3>
    {view.latestReport?.stale ? <p className="inline-warning">Earlier report: confirm the updated details and run research again to create an updated report.</p> : null}
    {ready ? <p>The retrieved evidence is ready to be explained in a structured report.</p> : null}
    {job?.status === "PENDING" ? <p role="status">Report is queued and waiting to start.</p> : null}
    {job?.status === "RUNNING" ? <p role="status">{humanReportStage(job.stage)}</p> : null}
    {job?.status === "FAILED" ? <p className="inline-error">{job.errorMessage ?? "Report generation stopped."}</p> : null}
    {view.latestReport ? <div className="workflow-actions"><Link className="primary-button" href={`/cases/${caseId}/report`}>Read report</Link><a className="secondary-button" href={`/api/cases/${caseId}/report/${view.latestReport.id}/pdf`}>Download PDF</a><button className="text-button" type="button" onClick={onInspect}>Report details</button></div> : null}
    {error ? <p className="inline-error" role="alert">{error}</p> : null}
    {ready ? <button className="primary-button" disabled={pending} onClick={() => void trigger("start")}>{pending ? "Queuing…" : "Generate report"}</button> : null}
    {job?.status === "PENDING" ? <button className="primary-button" disabled={pending} onClick={() => void trigger("recover")}>{pending ? "Resuming…" : "Resume report"}</button> : null}
    {job?.status === "FAILED" ? <button className="primary-button" disabled={pending} onClick={() => void trigger("retry")}>{pending ? "Retrying…" : "Retry report"}</button> : null}
    {job?.status === "COMPLETED" && view.latestReport && !view.latestReport.stale && caseStatus === "REPORT_COMPLETE" ? <button className="secondary-button" disabled={pending} onClick={() => void trigger("regenerate")}>{pending ? "Queuing…" : "Generate a new version"}</button> : null}
  </aside>;
}
