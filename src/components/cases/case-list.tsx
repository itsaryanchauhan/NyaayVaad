import Link from "next/link";

import type { CaseRecord } from "@/repositories/contracts";

export function CaseList({ cases }: { cases: CaseRecord[] }) {
  if (cases.length === 0) {
    return (
      <div className="empty-cases">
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
            <p>Updated {item.updatedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
          <span className={`status-badge ${item.status === "READY_FOR_RESEARCH" ? "ready" : ""}`}>
            {item.status === "READY_FOR_RESEARCH" ? "Intake ready" : "Intake in progress"}
          </span>
        </Link>
      ))}
    </div>
  );
}
