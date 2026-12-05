// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CaseInspector } from "@/components/cases/case-inspector";
import type { ReportViewClient } from "@/components/reports/report-panel";

const profile = {
  issue: "Rent dispute", issueConfidence: .9, jurisdiction: "Delhi", jurisdictionConfidence: .9,
  facts: "Fixed rent agreement", factsConfidence: .9, desiredOutcome: "Compensation",
  desiredOutcomeConfidence: .9, completenessScore: .9,
};
const report: ReportViewClient = { caseStatus: "READY_FOR_RESEARCH", job: null, latestReport: null, versions: [], corpusStats: null };

afterEach(cleanup);

describe("CaseInspector", () => {
  it("shows the latest report stage even when the job timestamp has not changed", () => {
    const job: NonNullable<ReportViewClient["job"]> = { id: "job-1", caseId: "case-1", userId: "user-1", status: "RUNNING",
      stage: "GENERATION", attempts: 1, errorCategory: null, errorMessage: null, leaseToken: null,
      leaseExpiresAt: null, startedAt: null, completedAt: null, createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z" };
    const props = { caseId: "case-1", activeTab: "report" as const, onTabChange: () => undefined,
      profile, status: "GENERATING_REPORT" as const, hasEvidence: true };
    const { rerender } = render(<CaseInspector {...props} report={{ ...report, job }} />);
    rerender(<CaseInspector {...props} report={{ ...report, job: { ...job, stage: "VERIFICATION" } }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking every legal claim against its sources.");
  });
  it("provides keyboard-accessible read-only tabs without workflow action buttons", () => {
    let active = "details" as const;
    const { rerender } = render(<CaseInspector caseId="case-1" activeTab={active} onTabChange={(tab) => { active = tab as "details"; }} profile={profile} status="READY_FOR_RESEARCH" research={null} report={report} hasEvidence={false} />);
    expect(screen.getByRole("tablist", { name: "Case information" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Legal research" }));
    rerender(<CaseInspector caseId="case-1" activeTab="research" onTabChange={() => undefined} profile={profile} status="READY_FOR_RESEARCH" research={null} report={report} hasEvidence={false} />);
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /begin research|start legal research|retry research/i })).not.toBeInTheDocument();
  });
});
