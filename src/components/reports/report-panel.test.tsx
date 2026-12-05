// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportPanel } from "@/components/reports/report-panel";

afterEach(cleanup);

describe("ReportPanel", () => {
  it("does not offer report generation when research completed without evidence", () => {
    render(
      <ReportPanel
        caseId="case-1"
        caseStatus="RESEARCH_COMPLETE"
        hasResearchEvidence={false}
        initialReport={{
          caseStatus: "RESEARCH_COMPLETE",
          job: null,
          latestReport: null,
          versions: [],
          corpusStats: null,
        }}
        onStatusChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Generate report" })).not.toBeInTheDocument();
    expect(screen.getByText(/requires at least one persisted evidence passage/)).toBeInTheDocument();
  });

  it("shows a human-readable live verification stage", () => {
    render(
      <ReportPanel
        caseId="case-1"
        caseStatus="GENERATING_REPORT"
        hasResearchEvidence
        initialReport={{
          caseStatus: "GENERATING_REPORT",
          job: {
            id: "job-1", caseId: "case-1", userId: "user-1", status: "RUNNING",
            attempts: 1, stage: "VERIFICATION", errorCategory: null, errorMessage: null,
            leaseToken: "lease", leaseExpiresAt: "2026-10-01T02:00:00.000Z",
            startedAt: "2026-09-30T00:00:00.000Z", completedAt: null,
            createdAt: "2026-09-30T00:00:00.000Z", updatedAt: "2026-09-30T00:01:00.000Z",
          },
          latestReport: null,
          versions: [],
          corpusStats: null,
        }}
        onStatusChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Checking every legal claim against its sources.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Generating report");
    expect(screen.getByRole("list", { name: "Report progress" })).toBeInTheDocument();
    expect(screen.getByText("Check sources")).toHaveAttribute("aria-current", "step");
  });
});
