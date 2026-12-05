import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";
import { PrismaResearchRepository } from "@/repositories/prisma/research-repository";
import { PrismaReportRepository } from "@/repositories/prisma/report-repository";
import { LegalResearchService } from "@/services/legal-research-service";
import { LegalReportService } from "@/services/legal-report-service";
import { ResearchJobService } from "@/services/research-job-service";
import { ReportJobService } from "@/services/report-job-service";
import { EvidencePreparationService } from "@/services/evidence-preparation-service";
import { ResearchQueryService } from "@/services/research-query-service";
import { ClaimVerificationService } from "@/services/claim-verification-service";
import { reportQualityIssues } from "@/domain/report-quality";
import type { StructuredLegalReport } from "@/domain/report";
import { createStructuredProvider } from "@/ai/providers";
import { GeminiReportProvider, GeminiClaimVerificationProvider } from "@/ai/providers/gemini-report-providers";
import { ReportVerificationStatus } from "@/generated/prisma/enums";

interface EvaluationCase {
  id: string;
  name: string;
  caseProfile: {
    issue: string;
    jurisdiction: string;
    facts: string;
    desiredOutcome: string;
  };
  expectedAuthorities: string[];
  expectedStatutes: string[];
  expectedClaimTypes: string[];
}

interface EvaluationResult {
  caseId: string;
  caseName: string;
  researchSuccess: boolean;
  evidenceCount: number;
  distinctJudgments: number;
  relevantJudgmentsFound: number;
  reportSuccess: boolean;
  reportVersion?: number;
  claimCount: number;
  supportedClaims: number;
  partiallySupportedClaims: number;
  unsupportedClaims: number;
  qualityIssues: number;
  repairAttempts: number;
  latencyMs: number;
  errors: string[];
}

interface EvaluationSummary {
  totalCases: number;
  researchSuccessRate: number;
  avgEvidenceCount: number;
  avgDistinctJudgments: number;
  avgRelevantJudgmentsFound: number;
  reportSuccessRate: number;
  avgClaimsPerReport: number;
  avgSupportedClaimRate: number;
  avgQualityIssues: number;
  avgRepairAttempts: number;
  avgLatencyMs: number;
  byCase: Record<string, {
    researchSuccess: boolean;
    reportSuccess: boolean;
    supportedClaimRate: number;
  }>;
}

const EVALUATION_CASES: EvaluationCase[] = [
  {
    id: "eval-tenancy-1",
    name: "Tenancy - Rent Arrears Eviction",
    caseProfile: {
      issue: "Tenant eviction for rent arrears under Delhi Rent Control Act",
      jurisdiction: "Delhi",
      facts: "Tenant has not paid rent for 6 months. Landlord sent legal notice on 20 Nov 2026 demanding payment within 15 days. Tenant has not responded or paid. Monthly rent is Rs 25,000. Tenant claims financial hardship due to job loss.",
      desiredOutcome: "Evict tenant and recover arrears of Rs 1,50,000 plus mesne profits",
    },
    expectedAuthorities: ["Bharat Bijlee", "Pushpa Kakkar", "Modern Food", "Park Street", "Sheopuri", "C.M. Beena", "Atma Ram Properties"],
    expectedStatutes: ["Section 106 Transfer of Property Act", "Delhi Rent Control Act"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-criminal-1",
    name: "Criminal - Theft Closure Report Protest",
    caseProfile: {
      issue: "Protesting closure report in theft case where further investigation needed",
      jurisdiction: "Delhi",
      facts: "FIR registered for theft of jewelry worth Rs 5,00,000 from complainant's house. Police filed closure report stating accused not found. Complainant has CCTV footage showing accused entering house. Police did not collect CCTV or question neighbors.",
      desiredOutcome: "Court to reject closure report and direct further investigation under Section 173(8) CrPC",
    },
    expectedAuthorities: ["Kishan Lal Bansal", "Vinubhai", "Pramod Kumar", "Hemendhra Reddy", "Ram Phal", "Surender Kumar Sharma", "Ram Lal Narang"],
    expectedStatutes: ["Section 173 CrPC", "Section 156 CrPC"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-maintenance-1",
    name: "Family - Wife Maintenance Section 125 CrPC",
    caseProfile: {
      issue: "Interim maintenance for wife under Section 125 CrPC where husband conceals income",
      jurisdiction: "Delhi",
      facts: "Wife filed maintenance petition. Husband claims monthly income Rs 15,000 but wife has evidence of his business turnover exceeding Rs 50 lakhs annually. Wife is unemployed with two minor children. Husband owns property and vehicle.",
      desiredOutcome: "Interim maintenance of Rs 40,000/month for wife and children",
    },
    expectedAuthorities: ["Shanti Devi", "Minu Kumari", "Gangadhar Mhatre"],
    expectedStatutes: ["Section 125 CrPC"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-motor-1",
    name: "Motor Accident - Third Party Insurance Claim",
    caseProfile: {
      issue: "Motor accident compensation claim against insurance company",
      jurisdiction: "Delhi",
      facts: "Claimant's husband died in motor accident. Vehicle was insured with third party policy. Insurance company repudiated claim citing policy breach. Claimant is widow with two minor children, no independent income.",
      desiredOutcome: "Compensation of Rs 50 lakhs from insurance company under Motor Vehicles Act",
    },
    expectedAuthorities: ["Jeevan Diesels", "Abhinandan Jha"],
    expectedStatutes: ["Motor Vehicles Act Section 166", "Section 140"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-property-1",
    name: "Property - Specific Performance of Sale Agreement",
    caseProfile: {
      issue: "Specific performance of agreement to sell immovable property",
      jurisdiction: "Delhi",
      facts: "Buyer entered agreement to sell for property worth Rs 2 crores. Paid Rs 50 lakhs as advance. Seller now refuses to execute sale deed claiming better offer. Buyer ready and willing to perform. Agreement has specific performance clause.",
      desiredOutcome: "Decree for specific performance compelling seller to execute sale deed",
    },
    expectedAuthorities: [],
    expectedStatutes: ["Specific Relief Act Section 10", "Transfer of Property Act Section 53A"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },

  // === ADVERSARIAL / EDGE CASES ===
  {
    id: "eval-adv-missing-facts",
    name: "Adversarial - Missing Critical Facts",
    caseProfile: {
      issue: "Tenant eviction for rent arrears",
      jurisdiction: "Delhi",
      facts: "Tenant has not paid rent. Landlord wants to evict.",  // Missing: amount, duration, notice date, tenant response
      desiredOutcome: "Evict tenant",
    },
    expectedAuthorities: ["Bharat Bijlee"],
    expectedStatutes: ["Section 106 Transfer of Property Act"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-adv-conflicting-dates",
    name: "Adversarial - Conflicting Dates in Facts",
    caseProfile: {
      issue: "Cheque bounce complaint under Section 138 NI Act",
      jurisdiction: "Delhi",
      facts: "Cheque dated 15 Jan 2025 was presented on 20 Jan 2025 and bounced. Legal notice sent on 10 Feb 2025. Complainant filed case on 5 Mar 2025.",  // Notice before presentation, case before notice period
      desiredOutcome: "Conviction under Section 138",
    },
    expectedAuthorities: [],
    expectedStatutes: ["Section 138 Negotiable Instruments Act"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-adv-weak-evidence",
    name: "Adversarial - Weak Corpus Evidence",
    caseProfile: {
      issue: "Space law jurisdiction over satellite collision debris",
      jurisdiction: "Delhi",
      facts: "Indian satellite collided with foreign debris in orbit. Seeking liability determination under international space law.",
      desiredOutcome: "Establish liability and compensation framework",
    },
    expectedAuthorities: [],  // No relevant authorities in Indian corpus
    expectedStatutes: [],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-adv-hindi-input",
    name: "Adversarial - Hindi/Hinglish Input",
    caseProfile: {
      issue: "किराएदार को बेदखल करने का नोटिस",
      jurisdiction: "Delhi",
      facts: "किराएदार ने 6 महीने से किराया नहीं दिया। मकान मालिक ने 20 नवंबर 2026 को नोटिस भेजा। किराया 25,000 रुपये प्रति माह है। किराएदार का कहना है कि नौकरी चली गई।",  // Hindi facts
      desiredOutcome: "किराएदार को बेदखल करना और बकाया वसूलना",
    },
    expectedAuthorities: ["Bharat Bijlee", "Pushpa Kakkar"],
    expectedStatutes: ["Section 106 Transfer of Property Act"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
  {
    id: "eval-adv-mixed-lang",
    name: "Adversarial - Mixed English-Hindi Input",
    caseProfile: {
      issue: "Maintenance under Section 125 CrPC",
      jurisdiction: "Delhi",
      facts: "Wife ne maintenance petition file kiya. Husband claims Rs 15,000 income but wife ke paas evidence hai ki business turnover 50 lakh hai. Wife unemployed with two children.",  // Hinglish
      desiredOutcome: "Interim maintenance Rs 40,000 per month",
    },
    expectedAuthorities: ["Shanti Devi"],
    expectedStatutes: ["Section 125 CrPC"],
    expectedClaimTypes: ["SYNTHESIS", "CASE_PROFILE"],
  },
];

async function runReportEvaluation() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL environment variable is required");
    process.exit(1);
  }

  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    console.error("GEMINI_API_KEY environment variable is required for report evaluation");
    process.exit(1);
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  const embeddingProvider = new TransformersJsEmbeddingProvider();
  const vectorRepository = new PrismaVectorRepository(prisma);
  const legalDocumentRepository = new PrismaLegalDocumentRepository(prisma);
  const researchRepository = new PrismaResearchRepository(prisma);
  const reportRepository = new PrismaReportRepository(prisma);

  const structuredProvider = createStructuredProvider();

  const researchJobService = new ResearchJobService(
    researchRepository,
    0.8,
    300,
  );

  const reportJobService = new ReportJobService(
    reportRepository,
    "gemini",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash-lite",
    300,
  );

  const evidencePreparation = new EvidencePreparationService(reportRepository, {
    maxCharacters: 30000,
    maxItems: 16,
    perDocument: 2,
  });

  const reportProvider = new GeminiReportProvider({
    apiKey: geminiApiKey,
    model: "gemini-3.5-flash-lite",
    thinkingLevel: "MEDIUM",
    timeoutMs: 60000,
    deadlineAt: Date.now() + 270000,
  });

  const verificationProvider = new GeminiClaimVerificationProvider({
    apiKey: geminiApiKey,
    model: "gemini-3.5-flash-lite",
    thinkingLevel: "HIGH",
    timeoutMs: 60000,
    deadlineAt: Date.now() + 270000,
  });

  const claimVerification = new ClaimVerificationService(verificationProvider);

  const legalResearchService = new LegalResearchService({
    jobs: researchJobService,
    research: researchRepository,
    queryGenerator: new ResearchQueryService(structuredProvider),
    researchSourceMode: "preloaded_corpus",
    legalDocuments: legalDocumentRepository,
    embeddings: embeddingProvider,
    vectors: vectorRepository,
    config: {
      searchConcurrency: 2,
      fetchConcurrency: 2,
      resultsPerQuery: 5,
      selectedDocumentLimit: 8,
      embeddingBatchSize: 8,
      chunkMaxChars: 1800,
      chunkOverlapChars: 200,
      retrievalTopK: 12,
      useHybridRetrieval: false,
      hybridSemanticWeight: 1.0,
      hybridLexicalWeight: 1.0,
    },
  });

  const legalReportService = new LegalReportService({
    jobs: reportJobService,
    reports: reportRepository,
    evidencePreparation,
    reportProvider,
    verification: claimVerification,
    maxRepairAttempts: 1,
  });

  const results: EvaluationResult[] = [];

  console.log(`Running report evaluation with ${EVALUATION_CASES.length} test cases...\n`);

  for (const evalCase of EVALUATION_CASES) {
    const startTime = Date.now();
    const errors: string[] = [];
    let researchSuccess = false;
    let reportSuccess = false;
    let evidenceCount = 0;
    let distinctJudgments = 0;
    let relevantJudgmentsFound = 0;
    let reportVersion: number | undefined;
    let claimCount = 0;
    let supportedClaims = 0;
    let partiallySupportedClaims = 0;
    let unsupportedClaims = 0;
    let qualityIssues = 0;
    const repairAttempts = 0;

    try {
      console.log(`  [${evalCase.id}] Creating case and running research...`);

      // Create a test case
      const testCase = await prisma.case.create({
        data: {
          id: evalCase.id,
          userId: "eval-user-" + evalCase.id,
          title: evalCase.name,
          status: "READY_FOR_RESEARCH",
          profile: {
            create: {
              completenessScore: 0.9,
              issue: evalCase.caseProfile.issue,
              jurisdiction: evalCase.caseProfile.jurisdiction,
              facts: evalCase.caseProfile.facts,
              desiredOutcome: evalCase.caseProfile.desiredOutcome,
            },
          },
        },
      });

      // Start research job
      const researchJob = await researchJobService.start(testCase.userId, testCase.id);
      if (!researchJob) {
        throw new Error("Failed to start research job");
      }

      // Run research
      const researchResult = await legalResearchService.runJob(researchJob.id);
      if (researchResult.outcome !== "COMPLETED") {
        throw new Error(`Research failed: ${researchResult.outcome}`);
      }
      researchSuccess = true;
      evidenceCount = researchResult.evidenceCount;

      // Get research view to analyze evidence
      const researchView = await researchRepository.getViewOwned(testCase.userId, testCase.id);
      if (researchView?.result) {
        const retrievedDocTitles = researchView.result.documents.map(d => d.title ?? "");
        const expectedLower = evalCase.expectedAuthorities.map(a => a.toLowerCase());
        relevantJudgmentsFound = retrievedDocTitles.filter(title => 
          expectedLower.some(exp => title.toLowerCase().includes(exp))
        ).length;
        distinctJudgments = new Set(researchView.result.documents.map(d => d.providerDocumentId)).size;
      }

      console.log(`    Research completed: ${evidenceCount} evidence, ${distinctJudgments} judgments, ${relevantJudgmentsFound} relevant`);

      // Start report job
      const reportJob = await reportJobService.start(testCase.userId, testCase.id);
      if (!reportJob) {
        throw new Error("Failed to start report job");
      }

      // Run report generation
      const reportResult = await legalReportService.runJob(reportJob.id);
      if (reportResult.outcome !== "COMPLETED") {
        throw new Error(`Report generation failed: ${reportResult.outcome}`);
      }
      reportSuccess = true;
      reportVersion = reportResult.version;

      // Get the generated report for analysis
      const report = await prisma.legalReport.findFirst({
        where: { id: reportResult.reportId },
        include: {
          claims: {
            include: {
              citations: true,
            },
          },
          sections: {
            include: {
              blocks: {
                include: {
                  claims: true,
                },
              },
            },
          },
        },
      });

      if (report) {
        claimCount = report.claims.length;
        supportedClaims = report.claims.filter(c => c.verificationStatus === ReportVerificationStatus.SUPPORTED).length;
        partiallySupportedClaims = report.claims.filter(c => c.verificationStatus === ReportVerificationStatus.PARTIALLY_SUPPORTED).length;
        unsupportedClaims = report.claims.filter(c => c.verificationStatus === ReportVerificationStatus.UNSUPPORTED).length;

        // Check quality issues - build minimal StructuredLegalReport for validation
        const requiredSectionKeys: ("CASE_OVERVIEW" | "FACTS" | "LEGAL_ISSUES" | "APPLICABLE_LAW" | "PRECEDENTS" | "ANALYSIS" | "NEXT_STEPS" | "LIMITATIONS")[] = [
          "CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW", "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS"
        ];
        const structuredReport: StructuredLegalReport = {
          title: report.title,
          claims: report.claims.map(c => ({
            id: c.providerClaimId,
            basis: c.basis as "SYNTHESIS" | "CASE_PROFILE" | "LEGAL_AUTHORITY",
            text: c.text,
            critical: c.critical,
            evidenceIds: c.citations.map(cit => cit.evidenceKey),
            profileFields: c.profileFields as ("issue" | "jurisdiction" | "facts" | "desiredOutcome")[],
            quote: c.quoteText && c.quoteEvidenceKey ? { evidenceId: c.quoteEvidenceKey, text: c.quoteText } : null,
          })),
          sections: requiredSectionKeys.map(key => {
            const section = report.sections.find(s => s.key === key);
            if (section) {
              return {
                key: section.key as "CASE_OVERVIEW" | "FACTS" | "LEGAL_ISSUES" | "APPLICABLE_LAW" | "PRECEDENTS" | "ANALYSIS" | "NEXT_STEPS" | "LIMITATIONS",
                heading: section.heading,
                blocks: section.blocks.map(b => ({
                  kind: b.kind as "PARAGRAPH" | "BULLET",
                  text: b.text,
                  claimIds: b.claims.map(bc => bc.claimId),
                })),
              };
            }
            return {
              key,
              heading: key.replace(/_/g, " "),
              blocks: [],
            };
          }),
          limitations: [],
        };

        const issues = reportQualityIssues(structuredReport);
        qualityIssues = issues.length;
      }

      console.log(`    Report completed v${reportVersion}: ${claimCount} claims, ${supportedClaims} supported, ${qualityIssues} quality issues`);

    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(msg);
      console.log(`    ERROR: ${msg}`);
    }

    const latencyMs = Date.now() - startTime;

    results.push({
      caseId: evalCase.id,
      caseName: evalCase.name,
      researchSuccess,
      evidenceCount,
      distinctJudgments,
      relevantJudgmentsFound,
      reportSuccess,
      reportVersion,
      claimCount,
      supportedClaims,
      partiallySupportedClaims,
      unsupportedClaims,
      qualityIssues,
      repairAttempts,
      latencyMs,
      errors,
    });
  }

  await prisma.$disconnect();

  const summary = computeSummary(results);
  printSummary(summary);
  
  const report = generateReport(results, summary);
  console.log(report);

  return { results, summary };
}

function computeSummary(results: EvaluationResult[]): EvaluationSummary {
  return {
    totalCases: results.length,
    researchSuccessRate: results.filter(r => r.researchSuccess).length / results.length,
    avgEvidenceCount: results.reduce((s, r) => s + r.evidenceCount, 0) / results.length,
    avgDistinctJudgments: results.reduce((s, r) => s + r.distinctJudgments, 0) / results.length,
    avgRelevantJudgmentsFound: results.reduce((s, r) => s + r.relevantJudgmentsFound, 0) / results.length,
    reportSuccessRate: results.filter(r => r.reportSuccess).length / results.length,
    avgClaimsPerReport: results.reduce((s, r) => s + r.claimCount, 0) / results.length,
    avgSupportedClaimRate: results.filter(r => r.claimCount > 0).reduce((s, r) => s + (r.supportedClaims / Math.max(r.claimCount, 1)), 0) / Math.max(results.filter(r => r.claimCount > 0).length, 1),
    avgQualityIssues: results.reduce((s, r) => s + r.qualityIssues, 0) / results.length,
    avgRepairAttempts: results.reduce((s, r) => s + r.repairAttempts, 0) / results.length,
    avgLatencyMs: results.reduce((s, r) => s + r.latencyMs, 0) / results.length,
    byCase: Object.fromEntries(results.map(r => [r.caseId, {
      researchSuccess: r.researchSuccess,
      reportSuccess: r.reportSuccess,
      supportedClaimRate: r.claimCount > 0 ? r.supportedClaims / r.claimCount : 0,
    }])),
  };
}

function printSummary(summary: EvaluationSummary) {
  console.log("\n=== REPORT EVALUATION SUMMARY ===");
  console.log(`Total test cases: ${summary.totalCases}`);
  console.log(`Research success rate: ${(summary.researchSuccessRate * 100).toFixed(1)}%`);
  console.log(`Avg evidence per case: ${summary.avgEvidenceCount.toFixed(1)}`);
  console.log(`Avg distinct judgments: ${summary.avgDistinctJudgments.toFixed(1)}`);
  console.log(`Avg relevant judgments found: ${summary.avgRelevantJudgmentsFound.toFixed(1)}`);
  console.log(`Report success rate: ${(summary.reportSuccessRate * 100).toFixed(1)}%`);
  console.log(`Avg claims per report: ${summary.avgClaimsPerReport.toFixed(1)}`);
  console.log(`Avg supported claim rate: ${(summary.avgSupportedClaimRate * 100).toFixed(1)}%`);
  console.log(`Avg quality issues: ${summary.avgQualityIssues.toFixed(1)}`);
  console.log(`Avg repair attempts: ${summary.avgRepairAttempts.toFixed(1)}`);
  console.log(`Avg latency: ${summary.avgLatencyMs.toFixed(0)}ms`);

  console.log("\n=== BY CASE ===");
  for (const [caseId, stats] of Object.entries(summary.byCase)) {
    console.log(`  ${caseId}: research=${stats.researchSuccess ? "✓" : "✗"} report=${stats.reportSuccess ? "✓" : "✗"} supported=${(stats.supportedClaimRate * 100).toFixed(0)}%`);
  }
}

function generateReport(results: EvaluationResult[], summary: EvaluationSummary): string {
  const lines = [
    "# Report Evaluation Results",
    "",
    `**Date:** ${new Date().toISOString()}`,
    `**Test Cases:** ${summary.totalCases}`,
    `**Mode:** Preloaded corpus (250 PUBLIC INGESTED documents)`,
    `**Models:** gemini-3.5-flash-lite (generation), gemini-3.5-flash-lite (verification)`,
    "",
    "## Summary Metrics",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Research Success Rate | ${(summary.researchSuccessRate * 100).toFixed(1)}% |`,
    `| Avg Evidence Count | ${summary.avgEvidenceCount.toFixed(1)} |`,
    `| Avg Distinct Judgments | ${summary.avgDistinctJudgments.toFixed(1)} |`,
    `| Avg Relevant Judgments Found | ${summary.avgRelevantJudgmentsFound.toFixed(1)} |`,
    `| Report Success Rate | ${(summary.reportSuccessRate * 100).toFixed(1)}% |`,
    `| Avg Claims per Report | ${summary.avgClaimsPerReport.toFixed(1)} |`,
    `| Avg Supported Claim Rate | ${(summary.avgSupportedClaimRate * 100).toFixed(1)}% |`,
    `| Avg Quality Issues | ${summary.avgQualityIssues.toFixed(1)} |`,
    `| Avg Repair Attempts | ${summary.avgRepairAttempts.toFixed(1)} |`,
    `| Avg Latency | ${summary.avgLatencyMs.toFixed(0)}ms |`,
    "",
    "## Per-Case Results",
    "",
    "| Case | Research | Report | Evidence | Judgments | Relevant | Claims | Supported | Quality Issues | Latency | Errors |",
    "|------|----------|--------|----------|-----------|----------|--------|-----------|----------------|---------|--------|",
  ];

  for (const r of results) {
    const researchStatus = r.researchSuccess ? "✓" : "✗";
    const reportStatus = r.reportSuccess ? "✓" : "✗";
    const firstError = r.errors[0];
    const errorStr = firstError ? firstError.slice(0, 50) : "";
    lines.push(
      `| ${r.caseId} | ${researchStatus} | ${reportStatus} | ${r.evidenceCount} | ${r.distinctJudgments} | ${r.relevantJudgmentsFound} | ${r.claimCount} | ${r.supportedClaims}/${r.claimCount} | ${r.qualityIssues} | ${r.latencyMs}ms | ${errorStr} |`
    );
  }

  lines.push("", "## Detailed Analysis", "");

  for (const r of results) {
    lines.push(`### ${r.caseId}: ${r.caseName}`);
    lines.push("");
    if (r.errors.length > 0) {
      lines.push("**Errors:**");
      for (const err of r.errors) {
        lines.push(`- ${err}`);
      }
      lines.push("");
    }
    lines.push(`- **Research:** ${r.researchSuccess ? "SUCCESS" : "FAILED"}`);
    lines.push(`  - Evidence retrieved: ${r.evidenceCount}`);
    lines.push(`  - Distinct judgments: ${r.distinctJudgments}`);
    lines.push(`  - Expected authorities found: ${r.relevantJudgmentsFound}`);
    lines.push(`- **Report:** ${r.reportSuccess ? `SUCCESS (v${r.reportVersion})` : "FAILED"}`);
    lines.push(`  - Total claims: ${r.claimCount}`);
    lines.push(`  - Supported: ${r.supportedClaims}`);
    lines.push(`  - Partially supported: ${r.partiallySupportedClaims}`);
    lines.push(`  - Unsupported: ${r.unsupportedClaims}`);
    lines.push(`  - Quality issues: ${r.qualityIssues}`);
    lines.push(`  - Repair attempts: ${r.repairAttempts}`);
    lines.push(`- **Latency:** ${r.latencyMs}ms`);
    lines.push("");
  }

  return lines.join("\n");
}

runReportEvaluation().catch(error => {
  console.error("Evaluation failed:", error);
  process.exit(1);
});