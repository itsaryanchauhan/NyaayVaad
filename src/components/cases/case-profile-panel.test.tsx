// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CaseProfilePanel } from "./case-profile-panel";

const sparse = {
  issue: "Company refusing to pay", issueConfidence: 1,
  jurisdiction: null, jurisdictionConfidence: 0,
  facts: "I got a job but the company refuses to pay me.", factsConfidence: 1,
  desiredOutcome: "Payment for work done", desiredOutcomeConfidence: 1,
  completenessScore: 0.75,
};
afterEach(cleanup);
describe("CaseProfilePanel", () => {
  it("replaces misleading percentages on an existing sparse profile with missing-context guidance", () => {
    render(<CaseProfilePanel profile={sparse} status="INTAKE" />);
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "More detail needed" })).toBeInTheDocument();
    expect(screen.getByText(/who is involved/i)).toBeInTheDocument();
    expect(screen.getByText(/jurisdiction still needs clarification/i)).toBeInTheDocument();
  });
  it("asks for review only after the profile is sufficiently detailed", () => {
    render(<CaseProfilePanel profile={{ ...sparse, jurisdiction: "Delhi", completenessScore: .9 }} status="INTAKE" />);
    expect(screen.getByRole("heading", { name: "Ready for your review" })).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
  it("keeps a confirmed profile clearly distinguished from an intake awaiting review", () => {
    render(<CaseProfilePanel profile={{ ...sparse, jurisdiction: "Delhi", completenessScore: .9 }} status="READY_FOR_RESEARCH" />);
    expect(screen.getByRole("heading", { name: "Details confirmed" })).toBeInTheDocument();
  });
});
