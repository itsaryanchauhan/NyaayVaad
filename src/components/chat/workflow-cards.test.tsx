// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IntakeReviewCard } from "@/components/chat/intake-review-card";
import { ResearchWorkflowCard } from "@/components/chat/research-workflow-card";
import { ReportWorkflowCard } from "@/components/chat/report-workflow-card";

const profile = {
  issue: "Rent dispute", issueConfidence: .9, jurisdiction: "Delhi", jurisdictionConfidence: .9,
  facts: "Fixed rent agreement", factsConfidence: .9, desiredOutcome: "Compensation",
  desiredOutcomeConfidence: .9, completenessScore: .9,
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("chat workflow cards", () => {
  it("confirms exactly the displayed profile hash", () => {
    const onConfirm = vi.fn();
    render(<IntakeReviewCard profile={profile} profileHash={"a".repeat(64)} pending={false} onConfirm={onConfirm} />);
    expect(screen.getByText(/If any detail is unknown, say so rather than guessing/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm these details" }));
    expect(onConfirm).toHaveBeenCalledWith("a".repeat(64));
  });

  it("prevents duplicate research starts while the first request is pending", () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    render(<ResearchWorkflowCard caseId="case-1" caseStatus="READY_FOR_RESEARCH" initialResearch={null} onChange={() => undefined} onStatusChange={() => undefined} onInspect={() => undefined} />);
    const button = screen.getByRole("button", { name: "Start legal research" });
    fireEvent.click(button); fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
  });

  it("summarizes completed research in chat without repeating the inspector source list", () => {
    render(<ResearchWorkflowCard
      caseId="case-1"
      caseStatus="RESEARCH_COMPLETE"
      initialResearch={{
        queries: [],
        job: {
          id: "job-1", caseId: "case-1", userId: "user-1", status: "COMPLETED",
          attempts: 1, stage: "COMPLETED", errorCategory: null, errorMessage: null,
          leaseToken: null, leaseExpiresAt: null, startedAt: "2026-09-30T00:00:00.000Z",
          completedAt: "2026-09-30T00:01:00.000Z", createdAt: "2026-09-30T00:00:00.000Z",
          updatedAt: "2026-09-30T00:01:00.000Z",
        },
        result: {
          queryCount: 3, candidateDocumentCount: 3,
          selectedDocumentCount: 3, evidenceCount: 6, keywords: [], statutes: [],
          completedAt: "2026-09-30T00:01:00.000Z",
          documents: [{
            documentId: "document-1", title: "A very long judgment title", citation: null,
            court: "Delhi High Court", decisionDate: null,
            canonicalUrl: "https://indiankanoon.org/doc/1/",
            sourceProvider: "INDIAN_KANOON", providerDocumentId: "1", bestScore: 0.91,
          }],
        },
      }}
      onChange={() => undefined}
      onStatusChange={() => undefined}
      onInspect={() => undefined}
    />);

    expect(screen.getByText(/3 candidate judgments/)).toBeInTheDocument();
    expect(screen.queryByText("A very long judgment title")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review research details" })).toBeInTheDocument();
  });

  it("describes report repair in user-facing language", () => {
    render(<ReportWorkflowCard
      caseId="case-1"
      caseStatus="GENERATING_REPORT"
      hasEvidence
      initialReport={{
        caseStatus: "GENERATING_REPORT",
        job: {
          id: "report-job-1", caseId: "case-1", userId: "user-1", status: "RUNNING",
          attempts: 1, stage: "REPAIR", errorCategory: null, errorMessage: null,
          leaseToken: "lease", leaseExpiresAt: "2026-09-30T00:02:00.000Z",
          startedAt: "2026-09-30T00:00:00.000Z", completedAt: null,
          createdAt: "2026-09-30T00:00:00.000Z", updatedAt: "2026-09-30T00:01:00.000Z",
        },
        latestReport: null,
        versions: [],
        corpusStats: null,
      }}
      onChange={() => undefined}
      onStatusChange={() => undefined}
      onInspect={() => undefined}
    />);

    expect(screen.getByRole("status")).toHaveTextContent("Revising claims that need stronger support");
    expect(screen.queryByText(/repair/i)).not.toBeInTheDocument();
  });
});
