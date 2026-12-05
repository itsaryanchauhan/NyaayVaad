import { z } from "zod";

import { EMBEDDING_MODEL } from "@/ai/embeddings/constants";

const fraction = z.coerce.number().min(0).max(1);

const serverEnvironmentSchema = z
  .object({
    DATABASE_URL: z.string().url(),
    DIRECT_URL: z.string().url(),
    NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
    CHAT_PROVIDER: z.literal("groq"),
    STRUCTURED_PROVIDER: z.literal("groq"),
    GROQ_API_KEY: z.string().min(1),
    GROQ_CHAT_MODEL: z.string().min(1),
    GROQ_STRUCTURED_MODEL: z.string().min(1),
    CASE_PROFILE_READY_THRESHOLD: fraction.default(0.8),
    CASE_PROFILE_MERGE_CONFIDENCE_FLOOR: fraction.default(0.55),
    CONVERSATION_RECENT_MESSAGE_LIMIT: z.coerce.number().int().min(4).max(30).default(10),
    CONVERSATION_SUMMARY_TRIGGER: z.coerce.number().int().min(8).max(100).default(16),
    CASE_DOCUMENT_MAX_BYTES: z.coerce.number().int().min(1_024).max(25 * 1024 * 1024).default(10 * 1024 * 1024),
    CASE_DOCUMENT_MAX_TEXT_CHARS: z.coerce.number().int().min(1_000).max(200_000).default(50_000),
    CASE_DOCUMENT_MAX_PER_MESSAGE: z.coerce.number().int().min(1).max(5).default(3),
    RESEARCH_SOURCE_MODE: z
      .enum(["preloaded_corpus", "live_indian_kanoon"])
      .default("preloaded_corpus"),
    INDIAN_KANOON_API_TOKEN: z.preprocess(
      (value) => value === "" ? undefined : value,
      z.string().min(1).optional(),
    ),
    INDIAN_KANOON_API_BASE_URL: z
      .literal("https://api.indiankanoon.org")
      .default("https://api.indiankanoon.org"),
    INDIAN_KANOON_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(20_000),
    INDIAN_KANOON_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    RESEARCH_SEARCH_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
    RESEARCH_FETCH_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
    RESEARCH_RESULTS_PER_QUERY: z.coerce.number().int().min(1).max(20).default(5),
    RESEARCH_SELECTED_DOCUMENT_LIMIT: z.coerce.number().int().min(1).max(20).default(8),
    RESEARCH_JOB_LEASE_SECONDS: z.coerce.number().int().min(60).max(1_800).default(300),
    EMBEDDING_MODEL: z.literal(EMBEDDING_MODEL).default(EMBEDDING_MODEL),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(32).default(8),
    LEGAL_CHUNK_MAX_CHARS: z.coerce.number().int().min(800).max(4_000).default(1_800),
    LEGAL_CHUNK_OVERLAP_CHARS: z.coerce.number().int().min(0).max(800).default(200),
    RETRIEVAL_TOP_K: z.coerce.number().int().min(1).max(50).default(12),
    RETRIEVAL_USE_HYBRID: z.coerce.boolean().default(false),
    RETRIEVAL_HYBRID_SEMANTIC_WEIGHT: z.coerce.number().min(0).max(5).default(1.0),
    RETRIEVAL_HYBRID_LEXICAL_WEIGHT: z.coerce.number().min(0).max(5).default(1.0),
    REPORT_PROVIDER: z.literal("gemini"),
    GEMINI_API_KEY: z.string().min(1),
    REPORT_MODEL: z.string().min(1),
    REPORT_VERIFICATION_MODEL: z.string().min(1),
    REPORT_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(180_000).default(60_000),
    REPORT_JOB_LEASE_SECONDS: z.coerce.number().int().min(60).max(1_800).default(300),
    REPORT_EVIDENCE_MAX_CHARS: z.coerce.number().int().min(2_000).max(100_000).default(30_000),
    REPORT_EVIDENCE_MAX_ITEMS: z.coerce.number().int().min(1).max(50).default(16),
    REPORT_EVIDENCE_PER_DOCUMENT: z.coerce.number().int().min(1).max(5).default(2),
    REPORT_MAX_REPAIR_ATTEMPTS: z.coerce.number().int().min(0).max(1).default(1),
  })
  .superRefine((environment, context) => {
    if (
      environment.RESEARCH_SOURCE_MODE === "live_indian_kanoon" &&
      !environment.INDIAN_KANOON_API_TOKEN
    ) {
      context.addIssue({
        code: "custom",
        path: ["INDIAN_KANOON_API_TOKEN"],
        message: "Indian Kanoon API token is required in live research mode",
      });
    }
    if (
      environment.CONVERSATION_SUMMARY_TRIGGER <=
      environment.CONVERSATION_RECENT_MESSAGE_LIMIT
    ) {
      context.addIssue({
        code: "custom",
        path: ["CONVERSATION_SUMMARY_TRIGGER"],
        message: "Summary trigger must exceed the recent message limit",
      });
    }
    if (environment.LEGAL_CHUNK_OVERLAP_CHARS >= environment.LEGAL_CHUNK_MAX_CHARS) {
      context.addIssue({
        code: "custom",
        path: ["LEGAL_CHUNK_OVERLAP_CHARS"],
        message: "Chunk overlap must be smaller than the maximum chunk size",
      });
    }
    if (environment.REPORT_EVIDENCE_PER_DOCUMENT > environment.REPORT_EVIDENCE_MAX_ITEMS) {
      context.addIssue({
        code: "custom",
        path: ["REPORT_EVIDENCE_PER_DOCUMENT"],
        message: "Per-document evidence cap cannot exceed the total evidence cap",
      });
    }
  });

export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;

export function parseServerEnv(
  environment: Record<string, string | undefined>,
): ServerEnvironment {
  return serverEnvironmentSchema.parse(environment);
}

let cachedEnvironment: ServerEnvironment | undefined;

export function getServerEnv(): ServerEnvironment {
  cachedEnvironment ??= parseServerEnv(process.env);
  return cachedEnvironment;
}
