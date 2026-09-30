export function humanReportStage(stage: string) {
  switch (stage) {
    case "EVIDENCE_PREPARATION": return "Preparing the most relevant evidence.";
    case "GENERATION": return "Drafting the evidence-grounded report.";
    case "VERIFICATION": return "Checking every legal claim against its sources.";
    case "REPAIR": return "Revising claims that need stronger support.";
    case "COMPLETED": return "The citation-checked report is ready.";
    default: return "Preparing the citation-checked report.";
  }
}
