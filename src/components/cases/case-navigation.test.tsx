// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CaseList } from "./case-list";
import { CaseProgress } from "./case-progress";
import { CitationLink } from "@/components/reports/citation-link";
afterEach(cleanup);
it("filters cases by title and completion without losing the search", () => {
  const common = {userId: "u", createdAt: new Date(), updatedAt: new Date()};
  render(<CaseList cases={[{...common,id:"a",title:"Rent deposit",status:"INTAKE"},{...common,id:"b",title:"Rent notice",status:"REPORT_COMPLETE"}]} />);
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:"Rent"}});
  fireEvent.change(screen.getByRole("combobox"), {target:{value:"complete"}});
  expect(screen.queryByText("Rent deposit")).not.toBeInTheDocument();
  expect(screen.getByText("Rent notice")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:"salary"}});
  expect(screen.getByText(/No matching cases/)).toBeInTheDocument();
});
it("keeps failed research on the research step with retry guidance", () => {
  render(<CaseProgress status="RESEARCH_FAILED" readyForReview />);
  expect(screen.getByText("Research")).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("status")).toHaveTextContent(/retry/);
});
it("opens the supporting excerpt when a report citation is selected", () => {
  render(<><CitationLink number={1} /><details id="source-1"><summary>Source</summary>Evidence</details></>);
  fireEvent.click(screen.getByRole("link", {name:"Read source 1"}));
  expect(document.getElementById("source-1")).toHaveAttribute("open");
});

it("shows case dates in India consistently across server and browser timezones", () => {
  const instant = new Date("2026-11-29T20:00:00Z");
  render(<CaseList cases={[{id:"date-case",userId:"u",title:"Date boundary",status:"INTAKE",createdAt:instant,updatedAt:instant}]} />);
  expect(screen.getByText(/Updated 30 Nov 2026/)).toBeInTheDocument();
});
