import { ArrowUpRight, FolderOpen } from "lucide-react";
import Link from "next/link";

import type { CaseRecord } from "@/repositories/contracts";

const statusLabels: Record<CaseRecord["status"], string> = {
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
    <div className="case-list">
      {cases.map((item) => (
        <Link href={`/cases/${item.id}`} className="case-row" key={item.id}>
          <div>
            <h2>{item.title}</h2>
            <p>
              Updated{" "}
              {item.updatedAt.toLocaleDateString("en-IN", {
                day: "numeric",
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
            <ArrowUpRight className="case-row-arrow" size={16} aria-hidden="true" />
          </div>
        </Link>
      ))}
    </div>
  );
}
