"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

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
};

interface ReportPanelProps {
  caseId: string;
  caseStatus: CaseStatusValue;
  hasResearchEvidence: boolean;
  initialReport: ReportViewClient;
  onStatusChange(status: CaseStatusValue): void;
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
  readOnly = false,
}: ReportPanelProps) {
  const [view, setView] = useState(initialReport);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [expiredLease, setExpiredLease] = useState<string | null>(null);
  useEffect(() => setView(initialReport), [initialReport]);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/cases/${caseId}/report`, { cache: "no-store" });
    const body = (await response.json()) as ApiBody;
    if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Report status could not be loaded.");
    const next = body.data as ReportViewClient;
    setView(next);
    if (next.job?.status === "RUNNING") onStatusChange("GENERATING_REPORT");
    if (next.job?.status === "COMPLETED") onStatusChange("REPORT_COMPLETE");
    if (next.job?.status === "FAILED") onStatusChange("REPORT_FAILED");
  }, [caseId, onStatusChange]);

  useEffect(() => {
    if (view.job?.status !== "PENDING" && view.job?.status !== "RUNNING") return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3_000);
    return () => window.clearInterval(timer);
  }, [refresh, view.job?.status]);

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
      <h2>{view.latestReport ? `Verified report v${view.latestReport.version}` : "Citation-grounded report"}</h2>
      {ready ? <p>Your persisted research evidence is ready for report generation.</p> : null}
      {missingEvidence ? <p>Report generation requires at least one persisted evidence passage. Retry research after loading the public corpus.</p> : null}
      {queued ? <p>The report is queued. Resume it if the original trigger was interrupted.</p> : null}
      {staleRunning ? <p>The report worker stopped responding. Resume the persisted job safely.</p> : null}
      {job?.status === "RUNNING" && !staleRunning ? (
        <p>Generating and checking citations — {job.stage.toLocaleLowerCase().replaceAll("_", " ")}.</p>
      ) : null}
      {job?.status === "FAILED" ? (
        <p className="report-failure">{job.errorMessage ?? "Report generation stopped before completion."}</p>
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
      {!readOnly && job?.status === "COMPLETED" && view.latestReport ? (
        <button className="secondary-button" disabled={pending} onClick={() => void trigger("regenerate")}>
          {pending ? "Queuing…" : "Generate a new version"}
        </button>
      ) : null}
    </section>
  );
}
