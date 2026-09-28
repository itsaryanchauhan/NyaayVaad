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
        }}
        onStatusChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Generate report" })).not.toBeInTheDocument();
    expect(screen.getByText(/requires at least one persisted evidence passage/)).toBeInTheDocument();
  });
});
