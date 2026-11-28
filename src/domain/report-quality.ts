import type { StructuredLegalReport } from "./report";

export interface ReportQualityIssue {
  sectionKey: StructuredLegalReport["sections"][number]["key"];
  claimIds: string[];
  reason: string;
}

/** Semantic purpose and support are checked independently by the claim verifier.
 * These checks catch structural quality failures without guessing from action verbs.
 * Kept separate from the persisted schema so existing reports remain readable.
 */
export function reportQualityIssues(report: StructuredLegalReport): ReportQualityIssue[] {
  const issues: ReportQualityIssue[] = [];
  const claims = new Map(report.claims.map((claim) => [claim.id, claim]));
  const seen = new Map<string, string>();
  for (const section of report.sections) {
    if (section.key === "LIMITATIONS") continue;
    for (const block of section.blocks) {
      const normalized = block.text.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu, " ").trim();
      const previousSection = seen.get(normalized);
      if (previousSection) {
        issues.push({
          sectionKey: section.key,
          claimIds: block.claimIds,
          reason: `This block duplicates content in ${previousSection}. Give this section a distinct purpose and independently grounded claim instead of repeating the same proposition.`,
        });
      } else {
        seen.set(normalized, section.key);
      }
      if (section.key === "NEXT_STEPS") {
        const claim = claims.get(block.claimIds[0]!);
        if (!claim || claim.basis !== "SYNTHESIS" || claim.profileFields.length === 0 || claim.evidenceIds.length === 0) {
          issues.push({
            sectionKey: section.key,
            claimIds: block.claimIds,
            reason: "Next steps must be prospective, case-specific SYNTHESIS claims citing both profile fields and legal evidence. State a concrete conditional check or action warranted by the cited rule; historical facts and generic legal summaries are not next steps.",
          });
        }
      }
    }
  }
  return issues;
}
