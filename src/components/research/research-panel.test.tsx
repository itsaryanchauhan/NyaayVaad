// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResearchPanel, type ResearchViewClient } from "@/components/research/research-panel";

afterEach(cleanup);

const completedWithoutEvidence: ResearchViewClient = {
  job: {
    id: "job-1",
    caseId: "case-1",
    userId: "user-1",
    status: "COMPLETED",
    attempts: 1,
    stage: "COMPLETED",
    errorCategory: null,
    errorMessage: null,
    leaseToken: null,
    leaseExpiresAt: null,
    startedAt: "2026-09-27T00:00:00.000Z",
    completedAt: "2026-09-27T00:01:00.000Z",
    createdAt: "2026-09-27T00:00:00.000Z",
    updatedAt: "2026-09-27T00:01:00.000Z",
  },
  queries: [],
  result: {
    queryCount: 5,
    candidateDocumentCount: 0,
    selectedDocumentCount: 0,
    evidenceCount: 0,
    keywords: [],
    statutes: [],
    completedAt: "2026-09-27T00:01:00.000Z",
    documents: [],
  },
};

describe("ResearchPanel", () => {
  it("does not describe an empty result as an evidence corpus ready for reporting", () => {
    render(
      <ResearchPanel
        caseId="case-1"
        caseStatus="RESEARCH_COMPLETE"
        initialResearch={completedWithoutEvidence}
        onStatusChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "No evidence available" })).toBeInTheDocument();
    expect(screen.getByText(/No public embedded judgments were available/)).toBeInTheDocument();
    expect(screen.queryByText(/can now be used to generate/)).not.toBeInTheDocument();
  });
});
