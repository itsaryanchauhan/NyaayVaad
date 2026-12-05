"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { humanReportStage } from "@/components/reports/report-stage";
import type { CaseStatusValue, ReportView } from "@/repositories/contracts";

export type ReportViewClient = Omit<ReportView, "job" | "latestReport" | "versions"> & {
  job: null | Omit<NonNullable<ReportView["job"]>, "createdAt" | "updatedAt" | "startedAt" | "completedAt" | "leaseExpiresAt"> & {
    createdAt: string;
    updatedAt: string;
    startedAt: string | null;
    completedAt: string | null;
    leaseExpiresAt: string | null;
  };
  latestReport: null | Omit<NonNullable<ReportView["latestReport"]>, "createdAt"> & { createdAt: string };
  versions: Array<Omit<ReportView["versions"][number], "createdAt"> & { createdAt: string }>;
  corpusStats: ReportView["corpusStats"];
};

interface ReportPanelProps {
  caseId: string;
  caseStatus: CaseStatusValue;
  hasResearchEvidence: boolean;
  initialReport: ReportViewClient;
  onStatusChange(status: CaseStatusValue): void;
  onChange?(view: ReportViewClient): void;
  readOnly?: boolean;
}

interface ApiBody {
  data?: ReportViewClient | ReportViewClient["job"];
  error?: { message?: string };
}

export function ReportPanel({
  caseId,
  caseStatus,
  hasResearchEvidence,
  initialReport,
  onStatusChange,
  onChange,
  readOnly = false,
}: ReportPanelProps) {
  const [localView, setView] = useState(initialReport);
  const view = readOnly ? initialReport : localView;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [expiredLease, setExpiredLease] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/cases/${caseId}/report`, { cache: "no-store" });
    const body = (await response.json()) as ApiBody;
    if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Report status could not be loaded.");
    const next = body.data as ReportViewClient;
    if (!active.current) return;
    setView(next);
    onChange?.(next);
    if (next.job?.status === "RUNNING") onStatusChange("GENERATING_REPORT");
    if (next.job?.status === "COMPLETED") onStatusChange("REPORT_COMPLETE");
    if (next.job?.status === "FAILED") onStatusChange("REPORT_FAILED");
  }, [caseId, onChange, onStatusChange]);

  useEffect(() => {
    if (readOnly || (view.job?.status !== "PENDING" && view.job?.status !== "RUNNING")) return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3_000);
    return () => window.clearInterval(timer);
  }, [readOnly, refresh, view.job?.status]);

  useEffect(() => {
    const lease = view.job?.status === "RUNNING" ? view.job.leaseExpiresAt : null;
    if (!lease) return;
    const timer = window.setTimeout(
      () => setExpiredLease(lease),
      Math.max(0, new Date(lease).getTime() - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [view.job?.leaseExpiresAt, view.job?.status]);

  async function trigger(action: "start" | "retry" | "recover" | "regenerate") {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const suffix = action === "start" ? "" : `/${action}`;
    try {
      const response = await fetch(`/api/cases/${caseId}/report${suffix}`, { method: "POST" });
      const body = (await response.json()) as ApiBody;
      if (!response.ok) throw new Error(body.error?.message ?? "Report generation could not be started.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Report generation could not be started.");
    } finally {
      setPending(false);
    }
  }

  const job = view.job;
  const ready = !job && caseStatus === "RESEARCH_COMPLETE" && hasResearchEvidence;
  const missingEvidence = !job && caseStatus === "RESEARCH_COMPLETE" && !hasResearchEvidence;
  const queued = job?.status === "PENDING";
  const staleRunning =
    job?.status === "RUNNING" &&
    job.leaseExpiresAt !== null &&
    job.leaseExpiresAt === expiredLease;
  const recoverable = queued || staleRunning;

  return (
    <section className="report-panel" aria-label="Legal research report">
      <p className="section-label">Research report</p>
      <h2>{view.latestReport ? `Research report v${view.latestReport.version}` : "Citation-grounded report"}</h2>
      {ready ? <p>Your persisted research evidence is ready for report generation.</p> : null}
      {missingEvidence ? <p>Report generation requires at least one persisted evidence passage. Retry research after loading the public corpus.</p> : null}
      {job ? (
        <div className={`report-job-status report-job-${job.status.toLowerCase()}`}>
          <div role="status" aria-live="polite">
            <strong>{job.status === "RUNNING" ? "Generating report" : job.status === "PENDING" ? "Report queued" : job.status === "FAILED" ? "Report needs attention" : "Report ready"}</strong>
            <p>{queued ? "The report is queued. Resume it if the original trigger was interrupted."
              : staleRunning ? "The report worker stopped responding. Resume the persisted job safely."
              : job.status === "FAILED" ? job.errorMessage ?? "Report generation stopped before completion."
              : humanReportStage(job.stage)}</p>
          </div>
          <ol className="report-progress" aria-label="Report progress">
            {[
              { id: "EVIDENCE_PREPARATION", label: "Prepare evidence" },
              { id: "GENERATION", label: "Draft report" },
              { id: "VERIFICATION", label: "Check sources" },
              { id: "COMPLETED", label: "Ready" },
            ].map((step) => <li key={step.id} aria-current={(job.stage === "REPAIR" ? "VERIFICATION" : job.stage) === step.id ? "step" : undefined}>{step.label}</li>)}
          </ol>
        </div>
      ) : null}
      {view.latestReport ? (
        <div className="report-actions">
          <Link className="primary-button" href={`/cases/${caseId}/report`}>Read report</Link>
          <a className="secondary-button" href={`/api/cases/${caseId}/report/${view.latestReport.id}/pdf`}>Download PDF</a>
          {view.latestReport.stale ? <p className="inline-warning">The case profile changed after this report was generated.</p> : null}
        </div>
      ) : null}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}
      {!readOnly && ready ? (
        <button className="primary-button" disabled={pending} onClick={() => void trigger("start")}>
          {pending ? "Queuing…" : "Generate report"}
        </button>
      ) : null}
      {!readOnly && recoverable ? (
        <button className="primary-button" disabled={pending} onClick={() => void trigger("recover")}>
          {pending ? "Resuming…" : "Resume report"}
        </button>
      ) : null}
      {!readOnly && job?.status === "FAILED" ? (
        <button className="primary-button" disabled={pending} onClick={() => void trigger("retry")}>
          {pending ? "Retrying…" : "Retry report"}
        </button>
      ) : null}
      {!readOnly && job?.status === "COMPLETED" && view.latestReport && !view.latestReport.stale && caseStatus === "REPORT_COMPLETE" ? (
        <details className="report-version-options">
          <summary>More report options</summary>
          <p>Create another version using the current confirmed facts and research.</p>
          <button className="secondary-button" disabled={pending} onClick={() => void trigger("regenerate")}>
            {pending ? "Queuing…" : "Generate a new version"}
          </button>
        </details>
      ) : null}
    </section>
  );
}
