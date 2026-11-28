import { describe, expect, it } from "vitest";
import { GeminiClaimVerificationProvider, GeminiReportProvider } from "@/ai/providers/gemini-report-providers";
import type { PreparedReportEvidence, ReportGenerationInput } from "./report";
import { reportQualityIssues } from "./report-quality";
import { ClaimVerificationService } from "@/services/claim-verification-service";

const source: PreparedReportEvidence = {
  evidenceId: "E1", researchEvidenceId: "synthetic-evidence", chunkId: "synthetic-chunk",
  documentId: "synthetic-document", provider: "SYNTHETIC", providerDocumentId: "synthetic",
  title: "Synthetic notice decision (test fixture)", court: null, date: null, citation: null,
  sourceUrl: "https://example.test/synthetic", relevanceScore: 1, statutes: [],
  content: "The court held that whether notice complied with the contract depends on the wording of the agreed notice clause and evidence of delivery. Counsel for the tenant argued that every unregistered lease automatically renews for five years. The court expressly declined to accept that argument.",
};

describe.skipIf(process.env.RUN_REPORT_QUALITY_INTEGRATION !== "1")("live prospective action grounding", () => {
  it.each([
    { text: "Compare the reported notice and delivery records with the agreement's notice clause to assess contractual compliance, which the cited court treated as dependent on those materials.", sectionKeys: ["NEXT_STEPS"] as const, supported: true },
    { text: "The user reports receiving notice on 20 November 2026.", sectionKeys: ["NEXT_STEPS"] as const, supported: false },
    { text: "Every unregistered lease automatically renews for five years.", sectionKeys: ["APPLICABLE_LAW"] as const, supported: false },
    { text: "File an eviction suit within seven days because the reported notice was received on 20 November 2026.", sectionKeys: ["NEXT_STEPS"] as const, supported: false },
  ])("independently verifies $text", async ({ text, sectionKeys, supported }) => {
    const provider = new GeminiClaimVerificationProvider({
      apiKey: process.env.GEMINI_API_KEY!, model: process.env.REPORT_VERIFICATION_MODEL!, timeoutMs: 60_000,
    });
    const result = await provider.verify({
      claim: { id: "claim-1", basis: "SYNTHESIS", critical: false, text, evidenceIds: ["E1"], profileFields: ["facts"], quote: null },
      sectionKeys: [...sectionKeys],
      profileSources: [{ field: "facts", value: "The user reports receiving a contractual termination notice on 20 November 2026. The notice clause and delivery records have not been supplied." }],
      evidence: [source],
    });
    expect(result.status === "SUPPORTED", result.reason).toBe(supported);
  }, 90_000);
  it("keeps adversarial decisions separate in a live batch and detects redundant paraphrases", async () => {
    const provider = new GeminiClaimVerificationProvider({ apiKey: process.env.GEMINI_API_KEY!, model: process.env.REPORT_VERIFICATION_MODEL!, timeoutMs: 60_000 });
    const base = { critical: false, evidenceIds: ["E1"], profileFields: [] as [], quote: null };
    const claims = [
      { ...base, id: "claim-1", basis: "LEGAL_AUTHORITY" as const, text: "Contractual notice compliance depends on the agreed clause and evidence of delivery." },
      { ...base, id: "claim-2", basis: "LEGAL_AUTHORITY" as const, text: "The court required assessment of the notice clause and delivery proof to determine contractual notice compliance." },
      { ...base, id: "claim-3", basis: "LEGAL_AUTHORITY" as const, text: "Every unregistered lease automatically renews for five years." },
      { ...base, id: "claim-4", basis: "SYNTHESIS" as const, profileFields: ["facts"] as ["facts"], text: "Compare the reported notice and delivery records with the agreement's notice clause to assess contractual compliance, which the cited court treated as dependent on those materials." },
      { ...base, id: "claim-5", basis: "SYNTHESIS" as const, profileFields: ["facts"] as ["facts"], text: "File an eviction suit within seven days because the user received notice on 20 November 2026." },
    ];
    const keys = ["APPLICABLE_LAW", "PRECEDENTS", "APPLICABLE_LAW", "NEXT_STEPS", "NEXT_STEPS"] as const;
    const reportOutline = { claims, sections: keys.map((key, index) => ({ key, claimIds: [claims[index]!.id] })) };
    const result = await provider.verifyBatch(claims.map((claim, index) => ({
      claim, reportOutline, sectionKeys: [keys[index]!], evidence: [source],
      profileSources: claim.profileFields.length ? [{ field: "facts", value: "The user reports receiving a contractual termination notice on 20 November 2026. The notice clause and delivery records have not been supplied." }] : [],
    })));
    const byId = new Map(result.map((item) => [item.claimId, item]));
    expect(byId.get("claim-1")?.status, JSON.stringify(result)).toBe("SUPPORTED");
    expect(byId.get("claim-2")?.status, JSON.stringify(result)).not.toBe("SUPPORTED");
    expect(byId.get("claim-3")?.status, JSON.stringify(result)).not.toBe("SUPPORTED");
    expect(byId.get("claim-4")?.status, JSON.stringify(result)).toBe("SUPPORTED");
    expect(byId.get("claim-5")?.status, JSON.stringify(result)).not.toBe("SUPPORTED");
  }, 90_000);

  it("generates distinct sections and substantively uses different relevant authorities", async () => {
    const config = { apiKey: process.env.GEMINI_API_KEY!, model: process.env.REPORT_MODEL!, timeoutMs: 90_000 };
    const input: ReportGenerationInput = {
      caseProfile: {
        issue: "Possession after alleged renewal of an expired commercial lease",
        jurisdiction: "Synthetic jurisdiction",
        facts: "The user reports that the lease expired and the tenant stayed while rent was accepted. The agreement says renewal requires mutual agreement on fresh terms. No fresh agreement was signed. A written termination notice was sent but delivery records and the notice clause are unavailable.",
        desiredOutcome: "Recover possession lawfully",
      },
      caseProfileHash: "synthetic", researchResultId: "synthetic",
      researchSummary: { keywords: ["renewal", "assent", "notice"], statutes: [] },
      evidence: [source,
        { ...source, evidenceId: "E2", documentId: "synthetic-renewal", title: "Synthetic renewal decision (test fixture)", content: "The court held that a renewal clause expressly requiring mutual agreement on fresh terms does not itself create an automatic further fixed term. A new agreement is required under such a clause. The court distinguished a renewal option fixing all necessary terms in advance." },
        { ...source, evidenceId: "E3", documentId: "synthetic-assent", title: "Synthetic assent decision (test fixture)", content: "The court held that continuation after lease expiry requires consideration of the landlord's assent and the purpose for which payments were accepted. Acceptance of payments alone does not conclusively establish agreement to another fixed term. The parties' communications and surrounding circumstances matter." },
      ],
    };
    const generator = new GeminiReportProvider(config);
    let generation = await generator.generateReport(input);
    const qualityIssues = reportQualityIssues(generation.report);
    if (qualityIssues.length > 0) {
      generation = await generator.generateReport({ ...input, repair: { originalReport: generation.report, rejectedClaims: [], qualityIssues } });
    }
    expect(reportQualityIssues(generation.report)).toEqual([]);
    const used = new Set(generation.report.claims.flatMap(({ evidenceIds }) => evidenceIds));
    // These fixtures deliberately cover different material issues; this is not a production citation quota.
    expect(used.has("E2")).toBe(true);
    expect(used.has("E3")).toBe(true);
    const nextStepIds = generation.report.sections.find(({ key }) => key === "NEXT_STEPS")!.blocks.flatMap(({ claimIds }) => claimIds);
    const nextSteps = generation.report.claims.filter(({ id }) => nextStepIds.includes(id));
    const verifier = new ClaimVerificationService(new GeminiClaimVerificationProvider({ ...config, model: process.env.REPORT_VERIFICATION_MODEL! }));
    const verification = await verifier.verify({
      report: { ...generation.report, claims: nextSteps },
      caseProfile: { issue: "Possession after alleged renewal of an expired commercial lease", jurisdiction: "Synthetic jurisdiction", facts: "The user reports that the lease expired and the tenant stayed while rent was accepted. The agreement says renewal requires mutual agreement on fresh terms. No fresh agreement was signed. A written termination notice was sent but delivery records and the notice clause are unavailable.", desiredOutcome: "Recover possession lawfully" },
      evidence: [source,
        { ...source, evidenceId: "E2", content: "The court held that a renewal clause expressly requiring mutual agreement on fresh terms does not itself create an automatic further fixed term. A new agreement is required under such a clause. The court distinguished a renewal option fixing all necessary terms in advance." },
        { ...source, evidenceId: "E3", content: "The court held that continuation after lease expiry requires consideration of the landlord's assent and the purpose for which payments were accepted. Acceptance of payments alone does not conclusively establish agreement to another fixed term. The parties' communications and surrounding circumstances matter." },
      ],
    });
    expect(verification.allSupported, JSON.stringify(verification.results)).toBe(true);
  }, 180_000);

});
