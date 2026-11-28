import { z } from "zod";
import type { StructuredLegalReport } from "./report";
import type { ReportQualityIssue } from "./report-quality";

const ids = z.array(z.string().min(1)).min(1);
export const reportResearchPlanSchema = z.object({
  sourceReview: z.array(z.object({
    evidenceId: z.string().min(1),
    relevance: z.enum(["MATERIAL", "BACKGROUND", "EXCLUDED"]),
    reason: z.string().min(1),
  }).strict()).min(1),
  evidenceGaps: z.array(z.object({ question: z.string().min(1), limitationIndexes: z.array(z.number().int().nonnegative()).min(1) }).strict()).optional(),
  issues: z.array(z.object({
    question: z.string().min(1),
    evidenceIds: ids,
    analysisClaimIds: ids,
    alternativeOrLimit: z.string().min(1),
    counterAnalysisClaimIds: ids,
    nextStepClaimIds: ids,
    limitationIndexes: z.array(z.number().int().nonnegative()),
  }).strict()).min(1),
}).strict();

/** Provider-only editorial plan. It is never persisted or treated as legal evidence.
 * Link checks ensure the model actually displays its proposed reasoning; semantic
 * support and whether that reasoning addresses the issue remain verifier duties.
 */
export function reportResearchPlanIssues(plan: unknown, report: StructuredLegalReport, evidenceIds: string[], expectedQuestions: string[] = []): ReportQualityIssue[] {
  const parsed = reportResearchPlanSchema.safeParse(plan);
  if (!parsed.success) return [{ sectionKey: "ANALYSIS", claimIds: [], reason: "Provide a complete researchPlan reviewing supplied evidence and mapping each material issue to displayed analysis, a separate alternative or limitation, and a grounded next step." }];
  const issues: ReportQualityIssue[] = [];
  for (const question of expectedQuestions) {
    const analyzed = parsed.data.issues.some(issue => issue.question === question);
    const limited = parsed.data.evidenceGaps?.some(gap => gap.question === question && gap.limitationIndexes.length > 0 && gap.limitationIndexes.every(index => index < report.limitations.length));
    if (!analyzed && !limited) issues.push({ sectionKey: "ANALYSIS", claimIds: [], reason: `The independently planned material question '${question}' is missing. Address it with grounded analysis, a separate competing interpretation or limit, and a prospective step; if legal support is insufficient, map it to an explicit substantive limitation in researchPlan.evidenceGaps instead of inventing law.` });
  }
  const allowed = new Set(evidenceIds);
  const reviewed = parsed.data.sourceReview.map(item => item.evidenceId);
  if (new Set(reviewed).size !== reviewed.length || reviewed.length !== allowed.size || reviewed.some(id => !allowed.has(id))) {
    issues.push({ sectionKey: "PRECEDENTS", claimIds: [], reason: "Review every supplied evidence passage exactly once in researchPlan.sourceReview, giving its material role or an explicit reason for exclusion. Reviewing a source does not require citing it." });
  }
  const claims = new Map(report.claims.map(c => [c.id, c]));
  function groundedLinks(claimIds: string[], sectionKey: "ANALYSIS" | "NEXT_STEPS", legalIds: string[]) {
    const displayed = new Set(report.sections.filter(s => s.key === sectionKey).flatMap(s => s.blocks.flatMap(b => b.claimIds)));
    return claimIds.every(id => {
      const c = claims.get(id);
      return displayed.has(id) && c?.basis === "SYNTHESIS" && c.profileFields.length > 0 && c.evidenceIds.some(e => legalIds.includes(e));
    });
  }
  const mainAnalysisOwners = new Map<string, string>();
  for (const issue of parsed.data.issues) {
    for (const id of issue.analysisClaimIds) {
      const previous = mainAnalysisOwners.get(id);
      if (previous && previous !== issue.question) issues.push({ sectionKey: "ANALYSIS", claimIds: [id], reason: `Give '${issue.question}' distinct case-specific reasoning instead of reusing the main analysis of '${previous}'. Separate questions turn on different legal conditions; use an explicit evidence gap if that condition lacks support.` });
      mainAnalysisOwners.set(id, issue.question);
    }
    if (issue.evidenceIds.some(id => !allowed.has(id))) {
      issues.push({ sectionKey: "ANALYSIS", claimIds: issue.analysisClaimIds, reason: `The material issue '${issue.question}' cites unavailable evidence.` });
    }
    if (!groundedLinks(issue.analysisClaimIds, "ANALYSIS", issue.evidenceIds)) {
      issues.push({ sectionKey: "ANALYSIS", claimIds: issue.analysisClaimIds, reason: `Display case-specific, source-grounded analysis of '${issue.question}'; a plan entry or abstract rule elsewhere does not provide analysis.` });
    }
    if (issue.counterAnalysisClaimIds.some(id => issue.analysisClaimIds.includes(id)) || !groundedLinks(issue.counterAnalysisClaimIds, "ANALYSIS", issue.evidenceIds)) {
      issues.push({ sectionKey: "ANALYSIS", claimIds: issue.counterAnalysisClaimIds, reason: `For '${issue.question}', display a separate grounded examination of the competing interpretation, qualifying condition or material limit: ${issue.alternativeOrLimit}. Do not repeat the main conclusion or invent an opposing rule.` });
    }
    if (!groundedLinks(issue.nextStepClaimIds, "NEXT_STEPS", issue.evidenceIds)) {
      issues.push({ sectionKey: "NEXT_STEPS", claimIds: issue.nextStepClaimIds, reason: `Display a concrete prospective next step addressing '${issue.question}', citing the reported facts and the supplied rule making that step relevant.` });
    }
    if (issue.limitationIndexes.some(index => index >= report.limitations.length)) {
      issues.push({ sectionKey: "LIMITATIONS", claimIds: [], reason: `Identify the actual missing facts or authority for '${issue.question}' in the report's limitations; plan limitationIndexes are zero-based references to that list.` });
    }
  }
  return issues;
}
