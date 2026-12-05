import { createChatProvider, createStructuredProvider } from "@/ai/providers";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";
import { IndianKanoonProvider } from "@/legal/providers/indian-kanoon-provider";
import { getServerEnv } from "@/lib/env/server";
import { PrismaCaseRepository } from "@/repositories/prisma/case-repository";
import { PrismaProfileRepository } from "@/repositories/prisma/profile-repository";
import { PrismaResearchRepository } from "@/repositories/prisma/research-repository";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import { CaseProfileService } from "@/services/case-profile-service";
import { CaseService } from "@/services/case-service";
import { CaseConfirmationService } from "@/services/case-confirmation-service";
import { IntakeReviewService } from "@/services/intake-review-service";
import { ChatService } from "@/services/chat-service";
import { ConversationMemoryService } from "@/services/conversation-memory-service";
import { ResearchJobService } from "@/services/research-job-service";
import { ResearchQueryService } from "@/services/research-query-service";
import { LegalResearchService } from "@/services/legal-research-service";
import {
  GeminiClaimVerificationProvider,
  GeminiReportProvider,
} from "@/ai/providers/gemini-report-providers";
import { PrismaReportRepository } from "@/repositories/prisma/report-repository";
import { ReportJobService } from "@/services/report-job-service";
import { EvidencePreparationService } from "@/services/evidence-preparation-service";
import { ClaimVerificationService } from "@/services/claim-verification-service";
import { LegalReportService } from "@/services/legal-report-service";
import { PdfKitReportRenderer } from "@/reports/pdf-report-renderer";
import { AppError } from "@/domain/errors";
import { DocumentExtractionService } from "@/documents/document-extraction-service";
import { PdfTextExtractor } from "@/documents/extractors/pdf-text-extractor";
import { DocxTextExtractor } from "@/documents/extractors/docx-text-extractor";
import { PlainTextExtractor } from "@/documents/extractors/plain-text-extractor";
import { PrismaCaseDocumentRepository } from "@/repositories/prisma/case-document-repository";
import { CaseDocumentService } from "@/services/case-document-service";

function createLegalSearchProvider(environment: ReturnType<typeof getServerEnv>) {
  if (environment.RESEARCH_SOURCE_MODE === "preloaded_corpus") return undefined;
  if (!environment.INDIAN_KANOON_API_TOKEN) {
    throw new AppError(
      "PROVIDER_AUTHENTICATION",
      "Live Indian Kanoon research is not configured.",
      500,
      false,
    );
  }
  return new IndianKanoonProvider({
    apiToken: environment.INDIAN_KANOON_API_TOKEN,
    baseUrl: environment.INDIAN_KANOON_API_BASE_URL,
    timeoutMs: environment.INDIAN_KANOON_TIMEOUT_MS,
    maxRetries: environment.INDIAN_KANOON_MAX_RETRIES,
  });
}

export function createServices() {
  const environment = getServerEnv();
  const caseRepository = new PrismaCaseRepository();
  const profileRepository = new PrismaProfileRepository();
  const caseDocumentRepository = new PrismaCaseDocumentRepository();
  const documentExtraction = new DocumentExtractionService(
    [new PdfTextExtractor(), new DocxTextExtractor(), new PlainTextExtractor()],
    {
      maxBytes: environment.CASE_DOCUMENT_MAX_BYTES,
      maxTextChars: environment.CASE_DOCUMENT_MAX_TEXT_CHARS,
    },
  );
  const structuredProvider = createStructuredProvider();
  const researchRepository = new PrismaResearchRepository();
  const legalDocumentRepository = new PrismaLegalDocumentRepository();
  const vectorRepository = new PrismaVectorRepository();
  const researchJobService = new ResearchJobService(
    researchRepository,
    environment.CASE_PROFILE_READY_THRESHOLD,
    environment.RESEARCH_JOB_LEASE_SECONDS,
  );
  const memoryService = new ConversationMemoryService(
    caseRepository,
    structuredProvider,
    environment.CONVERSATION_RECENT_MESSAGE_LIMIT,
    environment.CONVERSATION_SUMMARY_TRIGGER,
  );
  const caseProfileService = new CaseProfileService(
    caseRepository,
    structuredProvider,
    environment.CASE_PROFILE_READY_THRESHOLD,
    environment.CASE_PROFILE_MERGE_CONFIDENCE_FLOOR,
  );
  const caseConfirmationService = new CaseConfirmationService(
    caseRepository,
    environment.CASE_PROFILE_READY_THRESHOLD,
  );
  const intakeReviewService = new IntakeReviewService(structuredProvider);

  const legalResearchService = new LegalResearchService({
    jobs: researchJobService,
    research: researchRepository,
    queryGenerator: new ResearchQueryService(structuredProvider),
    researchSourceMode: environment.RESEARCH_SOURCE_MODE,
    searchProvider: createLegalSearchProvider(environment),
    legalDocuments: legalDocumentRepository,
    embeddings: new TransformersJsEmbeddingProvider(),
    vectors: vectorRepository,
    config: {
      searchConcurrency: environment.RESEARCH_SEARCH_CONCURRENCY,
      fetchConcurrency: environment.RESEARCH_FETCH_CONCURRENCY,
      resultsPerQuery: environment.RESEARCH_RESULTS_PER_QUERY,
      selectedDocumentLimit: environment.RESEARCH_SELECTED_DOCUMENT_LIMIT,
      embeddingBatchSize: environment.EMBEDDING_BATCH_SIZE,
      chunkMaxChars: environment.LEGAL_CHUNK_MAX_CHARS,
      chunkOverlapChars: environment.LEGAL_CHUNK_OVERLAP_CHARS,
      retrievalTopK: environment.RETRIEVAL_TOP_K,
      useHybridRetrieval: environment.RETRIEVAL_USE_HYBRID,
      hybridSemanticWeight: environment.RETRIEVAL_HYBRID_SEMANTIC_WEIGHT,
      hybridLexicalWeight: environment.RETRIEVAL_HYBRID_LEXICAL_WEIGHT,
    },
  });
  const reportRepository = new PrismaReportRepository();
  const reportDeadlineAt = Date.now() + 270_000;
  const reportProvider = new GeminiReportProvider({
    apiKey: environment.GEMINI_API_KEY,
    model: environment.REPORT_MODEL,
    ...(/^gemini-3\./.test(environment.REPORT_MODEL) ? { thinkingLevel: "MEDIUM" as const } : {}),
    timeoutMs: environment.REPORT_TIMEOUT_MS,
    deadlineAt: reportDeadlineAt,
  });
  const verificationProvider = new GeminiClaimVerificationProvider({
    apiKey: environment.GEMINI_API_KEY,
    model: environment.REPORT_VERIFICATION_MODEL,
    ...(/^gemini-3\./.test(environment.REPORT_VERIFICATION_MODEL) ? { thinkingLevel: "HIGH" as const } : {}),
    timeoutMs: environment.REPORT_TIMEOUT_MS,
    deadlineAt: reportDeadlineAt,
  });
  const reportJobService = new ReportJobService(
    reportRepository,
    environment.REPORT_PROVIDER,
    environment.REPORT_MODEL,
    environment.REPORT_VERIFICATION_MODEL,
    environment.REPORT_JOB_LEASE_SECONDS,
  );
  const evidencePreparation = new EvidencePreparationService(reportRepository, {
    maxCharacters: environment.REPORT_EVIDENCE_MAX_CHARS,
    maxItems: environment.REPORT_EVIDENCE_MAX_ITEMS,
    perDocument: environment.REPORT_EVIDENCE_PER_DOCUMENT,
  });
  const legalReportService = new LegalReportService({
    jobs: reportJobService,
    reports: reportRepository,
    evidencePreparation,
    reportProvider,
    verification: new ClaimVerificationService(verificationProvider),
    maxRepairAttempts: environment.REPORT_MAX_REPAIR_ATTEMPTS,
  });

  return {
    caseRepository,
    profileRepository,
    caseService: new CaseService(caseRepository),
    caseConfirmationService,
    caseDocumentService: new CaseDocumentService(caseDocumentRepository, documentExtraction),
    researchJobService,
    legalResearchService,
    reportJobService,
    legalReportService,
    reportRenderer: new PdfKitReportRenderer(),
    chatService: new ChatService(
      caseRepository,
      createChatProvider(),
      memoryService,
      caseProfileService,
      caseDocumentRepository,
      intakeReviewService,
      caseConfirmationService,
      environment.CASE_PROFILE_READY_THRESHOLD,
    ),
  };
}
