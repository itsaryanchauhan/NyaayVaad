import type { CaseProfileState } from "@/domain/case-profile";
import type { ExtractedCaseDocument } from "@/documents/interfaces/document-text-extractor";
import type { ResearchCaseStatusValue } from "@/domain/research";
import type {
  ResearchJobStatusValue,
} from "@/domain/research";
import type { LegalSearchResult } from "@/legal/interfaces/legal-search-provider";
import type { ResearchPlan } from "@/domain/research";
import type {
  ClaimVerificationStatus,
  PreparedReportEvidence,
  ProfileField,
  ProviderUsage,
  StructuredLegalReport,
} from "@/domain/report";

export type CaseStatusValue = ResearchCaseStatusValue;
export type MessageRoleValue = "USER" | "ASSISTANT";

export interface ProfileRecord {
  id: string;
  userId: string;
  name: string;
  onboardingDone: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CaseRecord {
  id: string;
  userId: string;
  title: string;
  status: CaseStatusValue;
  createdAt: Date;
  updatedAt: Date;
}

export interface CaseProfileRecord extends CaseProfileState {
  id: string;
  caseId: string;
  confirmedAt: Date | null;
  confirmedHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageRecord {
  id: string;
  caseId: string;
  role: MessageRoleValue;
  content: string;
  provider: string | null;
  model: string | null;
  clientRequestId: string | null;
  inReplyToMessageId: string | null;
  createdAt: Date;
  attachments?: CaseDocumentMetadata[];
}

export type CaseDocumentMetadata = Pick<
  CaseDocumentRecord,
  "id" | "caseId" | "originalName" | "mediaType" | "byteSize" | "createdAt"
>;

export interface CaseDocumentRecord extends ExtractedCaseDocument {
  id: string;
  caseId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CaseDocumentRepository {
  saveOwned(userId: string, caseId: string, document: ExtractedCaseDocument): Promise<CaseDocumentRecord | null>;
  listOwned(userId: string, caseId: string): Promise<CaseDocumentRecord[] | null>;
  linkToUserMessageOwned(input: {
    userId: string;
    caseId: string;
    messageId: string;
    documentIds: string[];
  }): Promise<boolean>;
  loadMessageContextOwned(userId: string, caseId: string, messageId: string): Promise<CaseDocumentRecord[] | null>;
}

export interface ConversationSummaryRecord {
  id: string;
  caseId: string;
  summary: string;
  summarizedUntilMessageId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CaseWithProfile extends CaseRecord {
  profile: CaseProfileRecord | null;
}

export type ConfirmProfileResult =
  | {
      outcome: "CONFIRMED" | "EXISTING";
      profile: CaseProfileRecord;
      message: MessageRecord;
    }
  | { outcome: "NOT_FOUND" | "NOT_READY" | "STALE" };

export type ResearchStageValue =
  | "QUEUED"
  | "QUERY_GENERATION"
  | "SEARCH"
  | "DOCUMENT_FETCH"
  | "NORMALIZATION"
  | "EMBEDDING"
  | "RETRIEVAL"
  | "COMPLETED";

export interface ResearchJobRecord {
  id: string;
  caseId: string;
  userId: string;
  status: ResearchJobStatusValue;
  attempts: number;
  stage: ResearchStageValue;
  errorCategory: string | null;
  errorMessage: string | null;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type StartResearchResult =
  | { outcome: "STARTED" | "EXISTING"; job: ResearchJobRecord }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_READY" };

export interface ResearchClaim {
  job: ResearchJobRecord;
  attemptId: string;
  attemptNumber: number;
  leaseToken: string;
  caseProfile: CaseProfileRecord;
  conversationSummary: string | null;
}

export type ResetResearchResult =
  | { outcome: "RESET"; job: ResearchJobRecord }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_RECOVERABLE" };

export interface ResearchRepository {
  startOwned(
    userId: string,
    caseId: string,
    readinessThreshold: number,
  ): Promise<StartResearchResult>;
  getOwned(userId: string, caseId: string): Promise<ResearchJobRecord | null>;
  claim(
    jobId: string,
    leaseToken: string,
    claimedAt: Date,
    leaseExpiresAt: Date,
  ): Promise<ResearchClaim | null>;
  renewLease(
    jobId: string,
    leaseToken: string,
    stage: ResearchStageValue,
    renewedAt: Date,
    leaseExpiresAt: Date,
  ): Promise<boolean>;
  resetOwned(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER",
    resetAt: Date,
  ): Promise<ResetResearchResult>;
  recordQueries(
    claim: ResearchClaim,
    plan: ResearchPlan,
  ): Promise<ResearchQueryRecord[]>;
  complete(input: {
    claim: ResearchClaim;
    queryCount: number;
    candidateDocumentCount: number;
    selectedDocumentCount: number;
    keywords: string[];
    statutes: string[];
    evidence: RetrievedEvidence[];
    completedAt: Date;
  }): Promise<boolean>;
  fail(input: {
    claim: ResearchClaim;
    category: string;
    message: string;
    failedAt: Date;
  }): Promise<boolean>;
  getViewOwned(userId: string, caseId: string): Promise<ResearchView | null>;
}

export interface ResearchQueryRecord {
  id: string;
  researchAttemptId: string;
  position: number;
  query: string;
  purpose: string;
  createdAt: Date;
}

export interface LegalDocumentRecord {
  id: string;
  sourceProvider: "INDIAN_KANOON";
  providerDocumentId: string;
  canonicalUrl: string;
  visibility: "PUBLIC" | "RESTRICTED" | "UNKNOWN";
  proceedingStatus: "DECIDED" | "ONGOING" | "UNKNOWN";
  ingestionStatus: "DISCOVERED" | "INGESTED" | "FAILED";
  title: string;
  court: string | null;
  decisionDate: Date | null;
  citation: string | null;
  caseNumber: string | null;
  judges: string[];
  statutes: string[];
  rawContent: string | null;
  normalizedContent: string | null;
  contentHash: string | null;
  ingestedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CorpusDocumentMetadataInput {
  sourceProvider: "INDIAN_KANOON";
  providerDocumentId: string;
  canonicalUrl: string;
  visibility: "PUBLIC" | "RESTRICTED" | "UNKNOWN";
  proceedingStatus: "DECIDED" | "ONGOING" | "UNKNOWN";
  title: string;
  court: string | null;
  decisionDate: Date | null;
  citation: string | null;
  caseNumber: string | null;
  judges: string[];
  statutes: string[];
}

export interface LegalDocumentRepository {
  upsertCorpusDocumentMetadata(
    input: CorpusDocumentMetadataInput,
  ): Promise<LegalDocumentRecord>;
  upsertSearchHit(input: {
    userId: string;
    caseId: string;
    researchJobId: string;
    researchQueryId: string;
    rank: number;
    document: LegalSearchResult;
  }): Promise<LegalDocumentRecord>;
  selectCandidates(input: {
    userId: string;
    caseId: string;
    researchJobId: string;
    researchAttemptId: string;
    limit: number;
  }): Promise<LegalDocumentRecord[]>;
  linkCorpusSelection(input: {
    claim: ResearchClaim;
    evidence: RetrievedEvidence[];
  }): Promise<number>;
  markIngestionFailed(documentId: string): Promise<void>;
}

export interface EmbeddedChunkInput {
  chunkIndex: number;
  content: string;
  contentHash: string;
  charStart: number;
  charEnd: number;
  paragraphStart: number;
  paragraphEnd: number;
  heading: string | null;
  embeddingModel: string;
  embedding: number[];
}

export interface IngestedDocumentCommit {
  documentId: string;
  documentContentHash: string;
  rawContent: string;
  normalizedContent: string;
  chunks: EmbeddedChunkInput[];
  title?: string;
  court?: string | null;
  decisionDate?: Date | null;
  citation?: string | null;
  caseNumber?: string | null;
  judges?: string[];
  statutes?: string[];
  visibility?: "PUBLIC" | "RESTRICTED" | "UNKNOWN";
  proceedingStatus?: "DECIDED" | "ONGOING" | "UNKNOWN";
}

export interface RetrievedEvidence {
  chunkId: string;
  documentId: string;
  content: string;
  semanticScore: number;
  sourceProvider: "INDIAN_KANOON";
  providerDocumentId: string;
  canonicalUrl: string;
  title: string;
  court: string | null;
  decisionDate: Date | null;
  citation: string | null;
  caseNumber: string | null;
  chunkIndex: number;
  heading: string | null;
  charStart: number;
  charEnd: number;
  paragraphStart: number;
  paragraphEnd: number;
}

export interface ResearchView {
  job: ResearchJobRecord;
  queries: Array<Pick<ResearchQueryRecord, "id" | "position" | "query" | "purpose">>;
  result: null | {
    queryCount: number;
    candidateDocumentCount: number;
    selectedDocumentCount: number;
    evidenceCount: number;
    keywords: string[];
    statutes: string[];
    completedAt: Date;
    documents: Array<{
      documentId: string;
      title: string;
      citation: string | null;
      court: string | null;
      decisionDate: Date | null;
      canonicalUrl: string;
      sourceProvider: "INDIAN_KANOON";
      providerDocumentId: string;
      bestScore: number;
    }>;
  };
}

export interface VectorRepository {
  replaceChunks(input: IngestedDocumentCommit): Promise<void>;
  retrieveForCase(input: {
    userId: string;
    caseId: string;
    queryEmbedding: number[];
    topK: number;
  }): Promise<RetrievedEvidence[]>;
  retrievePublicCorpus(input: {
    queryEmbedding: number[];
    topK: number;
    kind?: "STATUTE";
  }): Promise<RetrievedEvidence[]>;
  retrievePublicCorpusHybrid(input: {
    queryEmbedding: number[];
    queryText: string;
    topK: number;
    kind?: "STATUTE";
    semanticWeight?: number;
    lexicalWeight?: number;
  }): Promise<RetrievedEvidence[]>;
}

export type ReportJobStatusValue = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
export type ReportStageValue =
  | "QUEUED"
  | "EVIDENCE_PREPARATION"
  | "GENERATION"
  | "VERIFICATION"
  | "REPAIR"
  | "COMPLETED";

export interface ReportJobRecord {
  id: string;
  caseId: string;
  userId: string;
  status: ReportJobStatusValue;
  attempts: number;
  stage: ReportStageValue;
  errorCategory: string | null;
  errorMessage: string | null;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type StartReportResult =
  | { outcome: "STARTED" | "EXISTING"; job: ReportJobRecord }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_READY" };

export type ResetReportResult =
  | { outcome: "RESET"; job: ReportJobRecord }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_RECOVERABLE" };

export interface ReportClaim {
  job: ReportJobRecord;
  attemptId: string;
  attemptNumber: number;
  leaseToken: string;
  researchResultId: string;
  caseProfile: CaseProfileRecord;
  caseProfileHash: string;
  researchKeywords: string[];
  researchStatutes: string[];
}

export interface ReportEvidenceCandidate extends Omit<PreparedReportEvidence, "evidenceId"> {
  rank: number;
}

export interface VerifiedReportClaim {
  claimId: string;
  status: ClaimVerificationStatus;
  reason: string;
  supportingEvidenceIds: string[];
}

export interface ReportCitationView {
  evidenceKey: string;
  researchEvidenceId: string;
  chunkId: string;
  documentId: string;
  provider: string;
  providerDocumentId: string;
  title: string;
  court: string | null;
  date: Date | null;
  citation: string | null;
  sourceUrl: string;
  excerpt: string;
}

export interface LegalReportView {
  id: string;
  caseId: string;
  caseTitle: string;
  version: number;
  isCurrent: boolean;
  title: string;
  createdAt: Date;
  caseProfileHash: string;
  stale: boolean;
  sections: Array<{
    key: string;
    heading: string;
    blocks: Array<{
      kind: "PARAGRAPH" | "BULLET";
      text: string;
      claimIds: string[];
    }>;
  }>;
  claims: Array<{
    id: string;
    providerClaimId: string;
    basis: "CASE_PROFILE" | "LEGAL_AUTHORITY" | "SYNTHESIS";
    text: string;
    critical: boolean;
    profileFields: ProfileField[];
    quoteText: string | null;
    verificationStatus: ClaimVerificationStatus;
    verificationReason: string;
    citations: ReportCitationView[];
  }>;
}

export interface ReportView {
  caseStatus: CaseStatusValue;
  job: ReportJobRecord | null;
  latestReport: LegalReportView | null;
  versions: Array<{ id: string; version: number; createdAt: Date; isCurrent: boolean }>;
  corpusStats: { totalDocuments: number; activeChunks: number } | null;
}

export interface ReportRepository {
  startOwned(userId: string, caseId: string): Promise<StartReportResult>;
  getOwned(userId: string, caseId: string): Promise<ReportJobRecord | null>;
  claim(input: {
    jobId: string;
    leaseToken: string;
    claimedAt: Date;
    leaseExpiresAt: Date;
    provider: string;
    model: string;
    verificationModel: string;
  }): Promise<ReportClaim | null>;
  renewLease(
    jobId: string,
    leaseToken: string,
    stage: ReportStageValue,
    renewedAt: Date,
    leaseExpiresAt: Date,
  ): Promise<boolean>;
  resetOwned(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER" | "REGENERATE",
    resetAt: Date,
  ): Promise<ResetReportResult>;
  loadEvidence(claim: ReportClaim): Promise<ReportEvidenceCandidate[]>;
  recordEvidenceSnapshot(input: {
    claim: ReportClaim;
    evidence: PreparedReportEvidence[];
    snapshotHash: string;
  }): Promise<boolean>;
  complete(input: {
    claim: ReportClaim;
    report: StructuredLegalReport;
    verifications: VerifiedReportClaim[];
    snapshotHash: string;
    usage: ProviderUsage;
    promptVersion: string;
    rendererVersion: string;
    completedAt: Date;
  }): Promise<{ completed: boolean; reportId?: string; version?: number }>;
  fail(input: {
    claim: ReportClaim;
    category: string;
    message: string;
    failedAt: Date;
  }): Promise<boolean>;
  getViewOwned(userId: string, caseId: string, reportId?: string): Promise<ReportView | null>;
  getReportOwned(userId: string, caseId: string, reportId: string): Promise<LegalReportView | null>;
}

export interface ProfileRepository {
  findByUserId(userId: string): Promise<ProfileRecord | null>;
  completeOnboarding(userId: string, name: string): Promise<ProfileRecord>;
}

export interface CaseRepository {
  listByUser(userId: string): Promise<CaseRecord[]>;
  create(userId: string, title: string): Promise<CaseRecord>;
  findOwnedById(userId: string, caseId: string): Promise<CaseWithProfile | null>;
  getProfileOwned(userId: string, caseId: string): Promise<CaseProfileRecord | null>;
  confirmProfileOwned(input: {
    userId: string;
    caseId: string;
    expectedHash: string;
    threshold: number;
    clientRequestId?: string;
    existingMessageId?: string;
    confirmedAt: Date;
  }): Promise<ConfirmProfileResult>;
  listMessagesOwned(userId: string, caseId: string): Promise<MessageRecord[]>;
  saveMessageOwned(
    userId: string,
    caseId: string,
    input: {
      role: MessageRoleValue;
      content: string;
      provider?: string;
      model?: string;
    },
  ): Promise<MessageRecord>;
  saveUserMessageOwned(
    userId: string,
    caseId: string,
    input: { content: string; clientRequestId: string; attachmentIds?: string[] },
  ): Promise<{ message: MessageRecord; created: boolean }>;
  saveAssistantReplyOwned(
    userId: string,
    caseId: string,
    input: {
      inReplyToMessageId: string;
      content: string;
      provider: string;
      model: string;
    },
  ): Promise<{ message: MessageRecord; created: boolean }>;
  findAssistantReplyOwned(
    userId: string,
    caseId: string,
    userMessageId: string,
  ): Promise<MessageRecord | null>;
  findRetryableUserMessageOwned(
    userId: string,
    caseId: string,
    userMessageId: string,
  ): Promise<MessageRecord | null>;
  updateProfileAndStatusOwned(
    userId: string,
    caseId: string,
    profile: CaseProfileState & Partial<Pick<CaseProfileRecord, "confirmedAt" | "confirmedHash">>,
    status: CaseStatusValue,
    expectedProfileHash?: string,
  ): Promise<CaseProfileRecord>;
  getSummaryOwned(userId: string, caseId: string): Promise<ConversationSummaryRecord | null>;
  getMessagesAfterOwned(
    userId: string,
    caseId: string,
    afterMessageId: string | null,
  ): Promise<MessageRecord[]>;
  upsertSummaryOwned(
    userId: string,
    caseId: string,
    summary: string,
    summarizedUntilMessageId: string,
  ): Promise<ConversationSummaryRecord>;
}
