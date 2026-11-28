import { describe, expect, it } from "vitest";
import { buildLegalReportUserPrompt, buildLegalReportSchemaRepairPrompt } from "./legal-report";
import type { ReportGenerationInput } from "@/domain/report";
const input: ReportGenerationInput = {
  caseProfile: {issue:"Renewal",jurisdiction:"Delhi",facts:"Notice reported",desiredOutcome:"Possession"},
  caseProfileHash:"hash", researchResultId:"result", researchSummary:{keywords:[],statutes:[]}, evidence:[],
  repair: {
    rejectedClaims:[{id:"claim-7",status:"UNSUPPORTED",reason:"Too broad"}],
    originalReport:{title:"Report",claims:[{id:"claim-7",basis:"LEGAL_AUTHORITY",text:"Overbroad rule",critical:true,evidenceIds:["E1"],profileFields:[],quote:null}],sections:[],limitations:["Gap"]},
  },
};
describe("report repair constraints", () => {
  it("explicitly preserves rejected critical identifiers in content and schema repairs", () => {
    for(const prompt of [buildLegalReportUserPrompt(input),buildLegalReportSchemaRepairPrompt(input,{},[])]) {
      expect(JSON.parse(prompt).requiredCriticalClaims).toEqual([{id:"claim-7",text:"Overbroad rule"}]);
      expect(prompt).toContain("same identifier");
    }
  });
});
