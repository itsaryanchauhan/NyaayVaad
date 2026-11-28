import { describe, expect, it } from "vitest";
import { reportResearchPlanIssues } from "./report-quality-plan";
import type { StructuredLegalReport } from "./report";

const claim = (id: string, text: string) => ({ id, text, basis: "SYNTHESIS" as const, evidenceIds: ["E1"], profileFields: ["facts" as const], critical: false, quote: null });
function fixture() {
  const claims = [claim("claim-1", "Conditional application to the reported lease."), claim("claim-2", "Competing inference from rent acceptance depends on proof of assent."), claim("claim-3", "Compare rent communications to test the competing inference.")];
  const report: StructuredLegalReport = { title: "Research", claims, sections: [{ key: "ANALYSIS", heading: "Analysis", blocks: claims.slice(0, 2).map(c => ({ kind: "PARAGRAPH", text: c.text, claimIds: [c.id] })) }, { key: "NEXT_STEPS", heading: "Steps", blocks: [{ kind: "BULLET", text: claims[2]!.text, claimIds: ["claim-3"] }] }], limitations: ["The full lease and applicable rent regime are not established."] };
  const plan = { sourceReview: [{ evidenceId: "E1", relevance: "MATERIAL", reason: "Governs assent" }, { evidenceId: "E2", relevance: "EXCLUDED", reason: "Duplicates the same rule" }], issues: [{ question: "Does accepting rent establish renewal?", evidenceIds: ["E1"], analysisClaimIds: ["claim-1"], alternativeOrLimit: "Acceptance may evidence assent but is not conclusive.", counterAnalysisClaimIds: ["claim-2"], nextStepClaimIds: ["claim-3"], limitationIndexes: [0] }] };
  return { report, plan };
}
describe("reportResearchPlanIssues", () => {
  it("accepts grounded analysis, a separate competing interpretation and an action while allowing relevant exclusions", () => {
    const {report, plan} = fixture();
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"])).toEqual([]);
  });
  it("rejects omission of an independently planned material question", () => {
    const { report, plan } = fixture();
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"], ["Does accepting rent establish renewal?", "What notice conditions control termination?"]).some(i => i.reason.includes("What notice"))).toBe(true);
  });
  it("rejects reusing the same main analysis for separate material questions", () => {
    const { report, plan } = fixture();
    plan.issues.push({ ...plan.issues[0]!, question: "Was notice effective?" });
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"]).some(i => i.reason.includes("distinct"))).toBe(true);
  });
  it("detects a material issue silently omitted from displayed analysis even if the plan discusses it", () => {
    const {report, plan} = fixture();
    report.sections[0]!.blocks.shift();
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"]).some(i => i.reason.includes("analysis"))).toBe(true);
  });
  it("rejects recycling the primary conclusion as the opposing position", () => {
    const {report, plan} = fixture();
    plan.issues[0]!.counterAnalysisClaimIds = ["claim-1"];
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"]).some(i => i.reason.includes("separate"))).toBe(true);
  });
  it("requires every supplied passage to be considered without requiring it to be cited", () => {
    const {report, plan} = fixture();
    plan.sourceReview.pop();
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"]).some(i => i.reason.includes("every supplied"))).toBe(true);
  });
  it("rejects ungrounded analysis and a next step missing the issue's legal support", () => {
    const {report, plan} = fixture();
    report.claims[0]!.profileFields = [];
    report.claims[2]!.evidenceIds = ["E2"];
    expect(reportResearchPlanIssues(plan, report, ["E1", "E2"]).length).toBeGreaterThanOrEqual(2);
  });
});
