import { createHash } from "node:crypto";

import type { PreparedReportEvidence, ReportGenerationInput } from "@/domain/report";
import type {
  ReportClaim,
  ReportEvidenceCandidate,
  ReportRepository,
} from "@/repositories/contracts";

interface EvidenceBudget {
  maxCharacters: number;
  maxItems: number;
  perDocument: number;
}

type EvidenceRepository = Pick<
  ReportRepository,
  "loadEvidence" | "recordEvidenceSnapshot"
>;

export interface PreparedReportContext {
  input: ReportGenerationInput;
  snapshotHash: string;
}

function assertTraceable(candidates: ReportEvidenceCandidate[]) {
  const evidenceIds = new Set<string>();
  for (const candidate of candidates) {
    if (evidenceIds.has(candidate.researchEvidenceId)) {
      throw new Error("Report evidence contains a duplicate research evidence id.");
    }
    evidenceIds.add(candidate.researchEvidenceId);
    if (
      !candidate.researchEvidenceId ||
      !candidate.chunkId ||
      !candidate.documentId ||
      !candidate.providerDocumentId ||
      !candidate.content.trim()
    ) {
      throw new Error("Report evidence is missing its source trace.");
    }
    const source = new URL(candidate.sourceUrl);
    if (source.protocol !== "https:") {
      throw new Error("Report evidence has an untrusted source URL.");
    }
  }
}

function stableSort(candidates: ReportEvidenceCandidate[]) {
  return [...candidates].sort(
    (left, right) =>
      left.rank - right.rank ||
      right.relevanceScore - left.relevanceScore ||
      left.researchEvidenceId.localeCompare(right.researchEvidenceId),
  );
}

function selectEvidence(
  candidates: ReportEvidenceCandidate[],
  budget: EvidenceBudget,
): ReportEvidenceCandidate[] {
  const sorted = stableSort(candidates);
  const firstByDocument: ReportEvidenceCandidate[] = [];
  const remaining: ReportEvidenceCandidate[] = [];
  const seenDocuments = new Set<string>();
  for (const candidate of sorted) {
    if (!seenDocuments.has(candidate.documentId)) {
      seenDocuments.add(candidate.documentId);
      firstByDocument.push(candidate);
    } else {
      remaining.push(candidate);
    }
  }

  const selected: ReportEvidenceCandidate[] = [];
  const counts = new Map<string, number>();
  let characters = 0;
  for (const candidate of [...firstByDocument, ...remaining]) {
    if (selected.length >= budget.maxItems) break;
    if ((counts.get(candidate.documentId) ?? 0) >= budget.perDocument) continue;
    if (characters + candidate.content.length > budget.maxCharacters) continue;
    selected.push(candidate);
    characters += candidate.content.length;
    counts.set(candidate.documentId, (counts.get(candidate.documentId) ?? 0) + 1);
  }
  return selected;
}

export class EvidencePreparationService {
  constructor(
    private readonly repository: EvidenceRepository,
    private readonly budget: EvidenceBudget,
  ) {}

  async prepare(claim: ReportClaim): Promise<PreparedReportContext> {
    const candidates = await this.repository.loadEvidence(claim);
    assertTraceable(candidates);
    const selected = selectEvidence(candidates, this.budget);
    if (selected.length === 0) {
      throw new Error("No traceable research evidence fits the report evidence budget.");
    }
    const evidence: PreparedReportEvidence[] = selected.map((candidate, index) => ({
      evidenceId: `E${index + 1}`,
      researchEvidenceId: candidate.researchEvidenceId,
      chunkId: candidate.chunkId,
      documentId: candidate.documentId,
      provider: candidate.provider,
      providerDocumentId: candidate.providerDocumentId,
      title: candidate.title,
      court: candidate.court,
      date: candidate.date,
      citation: candidate.citation,
      sourceUrl: candidate.sourceUrl,
      content: candidate.content,
      relevanceScore: candidate.relevanceScore,
      statutes: candidate.statutes,
    }));
    const snapshotHash = createHash("sha256")
      .update(
        JSON.stringify(
          evidence.map(({ evidenceId, researchEvidenceId, chunkId, content }) => ({
            evidenceId,
            researchEvidenceId,
            chunkId,
            content,
          })),
        ),
      )
      .digest("hex");
    const recorded = await this.repository.recordEvidenceSnapshot({
      claim,
      evidence,
      snapshotHash,
    });
    if (!recorded) throw new Error("REPORT_LEASE_LOST");
    return {
      snapshotHash,
      input: {
        caseProfile: {
          issue: claim.caseProfile.issue,
          jurisdiction: claim.caseProfile.jurisdiction,
          facts: claim.caseProfile.facts,
          desiredOutcome: claim.caseProfile.desiredOutcome,
        },
        caseProfileHash: claim.caseProfileHash,
        researchResultId: claim.researchResultId,
        researchSummary: {
          keywords: claim.researchKeywords,
          statutes: claim.researchStatutes,
        },
        evidence,
      },
    };
  }
}
