import type { CaseStatusValue } from "@/repositories/contracts";

export function CaseProgress({ status, readyForReview }: { status: CaseStatusValue; readyForReview: boolean }) {
  const current = status === "INTAKE" ? (readyForReview ? 1 : 0) : status === "READY_FOR_RESEARCH" ? 1 : ["RESEARCHING", "RESEARCH_FAILED"].includes(status) ? 2 : 3;
  const hints: Record<CaseStatusValue, string> = {
    INTAKE: readyForReview ? "Review the captured facts below before starting research." : "Describe what happened and what you want to resolve.",
    READY_FOR_RESEARCH: "Your facts are confirmed. Start legal research below.",
    RESEARCHING: "Research is running. You can review your case details while you wait.",
    RESEARCH_FAILED: "Research needs attention. Review the message below and retry.",
    RESEARCH_COMPLETE: "Research is ready. Review the evidence and generate your report.",
    GENERATING_REPORT: "Your report is being prepared from the saved research evidence.",
    REPORT_COMPLETE: "Your report is ready to read and download.",
    REPORT_FAILED: "Report preparation needs attention. Review the message below and retry.",
  };
  return <nav className="case-progress" aria-label="Case progress">
    <ol>{["Describe case", "Review facts", "Research", "Report"].map((label, index) => <li key={label} aria-current={index === current ? "step" : undefined} data-complete={index < current || status === "REPORT_COMPLETE"}><span aria-hidden="true">{index + 1}</span>{label}</li>)}</ol>
    <p role="status">{hints[status]}</p>
  </nav>;
}
