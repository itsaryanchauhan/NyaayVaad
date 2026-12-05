// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CaseWorkspace } from "./case-workspace";
import type { ReportViewClient } from "@/components/reports/report-panel";
const profile = { issue: "Tenancy", issueConfidence: 1, jurisdiction: "Delhi", jurisdictionConfidence: 1, facts: "A lease expired.", factsConfidence: 1, desiredOutcome: "Recover possession", desiredOutcomeConfidence: 1, completenessScore: .9 };
const report: ReportViewClient = { caseStatus: "REPORT_COMPLETE", job: null, corpusStats: null, versions: [], latestReport: { id: "r1", caseId: "c1", caseTitle: "Tenancy", title: "Report", version: 1, isCurrent: true, stale: false, caseProfileHash: "hash", createdAt: "2026-12-01T00:00:00Z", sections: [], claims: [] } };
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it("opens a completed case on its report with one visible pane and no composer", () => {
  vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
  render(<CaseWorkspace caseId="c1" initialMessages={[]} initialProfile={profile} initialStatus="REPORT_COMPLETE" initialReport={report} />);
  expect(screen.getByRole("tab",{name:"Final report"})).toHaveAttribute("aria-selected","true");
  expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
  expect(screen.getByRole("link",{name:"Read report"})).toBeVisible();
  expect(screen.queryByRole("textbox",{name:"Message"})).not.toBeInTheDocument();
});
it("preserves an unsent message while changing workspace tabs", () => {
  vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
  render(<CaseWorkspace caseId="c1" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
  fireEvent.change(screen.getByRole("textbox",{name:"Message"}),{target:{value:"An unsent clarification"}});
  fireEvent.click(screen.getByRole("tab",{name:"Case details"}));
  expect(screen.queryByRole("textbox",{name:"Message"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab",{name:"Conversation"}));
  expect(screen.getByRole("textbox",{name:"Message"})).toHaveValue("An unsent clarification");
});
it("supports keyboard navigation between the workspace tabs", () => {
  vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
  render(<CaseWorkspace caseId="c1" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
  fireEvent.keyDown(screen.getByRole("tab",{name:"Conversation"}),{key:"End"});
  expect(screen.getByRole("tab",{name:"Final report"})).toHaveFocus();
  expect(screen.getByRole("tab",{name:"Final report"})).toHaveAttribute("aria-selected","true");
});
it("moves keyboard focus to Conversation when updating details", () => {
  vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
  render(<CaseWorkspace caseId="c1" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
  fireEvent.click(screen.getByRole("tab",{name:"Case details"}));
  const button=screen.getByRole("button",{name:"Update details in conversation"});
  button.focus(); fireEvent.click(button);
  expect(screen.getByRole("tab",{name:"Conversation"})).toHaveFocus();
});
