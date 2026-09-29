// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IntakeReviewCard } from "@/components/chat/intake-review-card";
import { ResearchWorkflowCard } from "@/components/chat/research-workflow-card";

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
});
