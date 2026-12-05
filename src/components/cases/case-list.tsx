"use client";

import { useState } from "react";
import { ArrowUpRight, FolderOpen } from "lucide-react";
import Link from "next/link";

import type { CaseRecord } from "@/repositories/contracts";

export const statusLabels: Record<CaseRecord["status"], string> = {
  INTAKE: "Intake in progress",
  READY_FOR_RESEARCH: "Intake ready",
  RESEARCHING: "Research in progress",
  RESEARCH_COMPLETE: "Research complete",
  RESEARCH_FAILED: "Research needs retry",
  GENERATING_REPORT: "Generating report",
  REPORT_COMPLETE: "Report complete",
  REPORT_FAILED: "Report needs retry",
};

export function CaseList({ cases }: { cases: CaseRecord[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = cases.filter((item) => item.title.toLowerCase().includes(query.toLowerCase()) && (filter === "all" || (filter === "complete" ? item.status === "REPORT_COMPLETE" : item.status !== "REPORT_COMPLETE")));
  if (cases.length === 0) {
    return (
      <div className="empty-cases">
        <div className="empty-chat-badge" aria-hidden="true">
          <FolderOpen size={20} />
        </div>
        <p className="empty-cases-kicker">Matter index</p>
        <h2>No cases yet</h2>
        <p>Create your first case and describe the legal problem in your own words.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="case-filters">
        <label>Find a case<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by case title" /></label>
        <label>Status<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All cases</option><option value="active">In progress</option><option value="complete">Report complete</option></select></label>
      </div>
      <p className="case-result-count" role="status">{visible.length} of {cases.length} cases</p>
      <div className="case-list">
      {visible.map((item) => (
        <Link href={`/cases/${item.id}`} className="case-row" key={item.id}>
          <div>
            <h2>{item.title}</h2>
            <p>
              Updated{" "}
              {item.updatedAt.toLocaleDateString("en-IN", {
                day: "numeric",
                timeZone: "Asia/Kolkata",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
          <div className="case-row-right">
            <span
              className={`status-badge ${["READY_FOR_RESEARCH", "RESEARCH_COMPLETE", "REPORT_COMPLETE"].includes(item.status) ? "ready" : ""}`}
            >
              <span className="chat-state-light" data-state={item.status} aria-hidden="true" />
              {statusLabels[item.status]}
            </span>
            <span className="case-next-action">{item.status === "REPORT_COMPLETE" ? "Open case & report" : item.status.endsWith("FAILED") ? "Review & retry" : item.status === "INTAKE" ? "Continue intake" : item.status === "READY_FOR_RESEARCH" ? "Start research" : item.status === "RESEARCH_COMPLETE" ? "Prepare report" : "View progress"}</span>
            <ArrowUpRight className="case-row-arrow" size={16} aria-hidden="true" />
          </div>
        </Link>
      ))}
      {visible.length === 0 ? <p className="empty-filter">No matching cases. Try another title or status.</p> : null}
      </div>
    </div>
  );
}
