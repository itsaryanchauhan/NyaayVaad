import { describe, expect, it } from "vitest";

import { parseServerEnv } from "@/lib/env/server";

const validEnvironment = {
  DATABASE_URL: "postgresql://runtime.example.test/postgres",
  DIRECT_URL: "postgresql://migrations.example.test/postgres",
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  CHAT_PROVIDER: "groq",
  STRUCTURED_PROVIDER: "groq",
  GROQ_API_KEY: "gsk_test",
  GROQ_CHAT_MODEL: "chat-model",
  GROQ_STRUCTURED_MODEL: "structured-model",
  INDIAN_KANOON_API_TOKEN: "ik_test",
  INDIAN_KANOON_API_BASE_URL: "https://api.indiankanoon.org",
  RESEARCH_SOURCE_MODE: "live_indian_kanoon",
  EMBEDDING_MODEL: "Xenova/bge-small-en-v1.5",
  REPORT_PROVIDER: "gemini",
  GEMINI_API_KEY: "gemini_test",
  REPORT_MODEL: "gemini-report-test",
  REPORT_VERIFICATION_MODEL: "gemini-verification-test",
};

describe("parseServerEnv", () => {
  it("applies bounded Milestone 1 defaults", () => {
    const parsed = parseServerEnv(validEnvironment);

    expect(parsed.CASE_PROFILE_READY_THRESHOLD).toBe(0.8);
    expect(parsed.CASE_PROFILE_MERGE_CONFIDENCE_FLOOR).toBe(0.55);
    expect(parsed.CONVERSATION_RECENT_MESSAGE_LIMIT).toBe(10);
    expect(parsed.CONVERSATION_SUMMARY_TRIGGER).toBe(16);
    expect(parsed.INDIAN_KANOON_TIMEOUT_MS).toBe(20_000);
    expect(parsed.RESEARCH_JOB_LEASE_SECONDS).toBe(300);
    expect(parsed.EMBEDDING_MODEL).toBe("Xenova/bge-small-en-v1.5");
    expect(parsed.LEGAL_CHUNK_MAX_CHARS).toBe(1_800);
    expect(parsed.LEGAL_CHUNK_OVERLAP_CHARS).toBe(200);
    expect(parsed.RETRIEVAL_TOP_K).toBe(12);
    expect(parsed.REPORT_TIMEOUT_MS).toBe(60_000);
    expect(parsed.REPORT_JOB_LEASE_SECONDS).toBe(300);
    expect(parsed.REPORT_EVIDENCE_MAX_CHARS).toBe(30_000);
    expect(parsed.REPORT_EVIDENCE_MAX_ITEMS).toBe(16);
    expect(parsed.REPORT_EVIDENCE_PER_DOCUMENT).toBe(2);
    expect(parsed.REPORT_MAX_REPAIR_ATTEMPTS).toBe(1);
  });

  it("rejects unsupported providers", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, CHAT_PROVIDER: "gemini" }),
    ).toThrow();
  });

  it("rejects thresholds outside zero and one", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, CASE_PROFILE_READY_THRESHOLD: "1.1" }),
    ).toThrow();
  });

  it("requires separate runtime and migration database URLs", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, DIRECT_URL: "" }),
    ).toThrow();
  });

  it("requires a server-only Indian Kanoon token", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, INDIAN_KANOON_API_TOKEN: "" }),
    ).toThrow();
  });

  it("defaults to preloaded corpus mode without an Indian Kanoon token", () => {
    const corpusEnvironment = Object.fromEntries(
      Object.entries(validEnvironment).filter(([key]) =>
        key !== "RESEARCH_SOURCE_MODE" && key !== "INDIAN_KANOON_API_TOKEN"),
    );

    expect(parseServerEnv(corpusEnvironment).RESEARCH_SOURCE_MODE).toBe("preloaded_corpus");
  });

  it("requires the Indian Kanoon token only in live mode", () => {
    expect(() => parseServerEnv({
      ...validEnvironment,
      RESEARCH_SOURCE_MODE: "live_indian_kanoon",
      INDIAN_KANOON_API_TOKEN: undefined,
    })).toThrow();
    expect(parseServerEnv({
      ...validEnvironment,
      RESEARCH_SOURCE_MODE: "preloaded_corpus",
      INDIAN_KANOON_API_TOKEN: undefined,
    }).INDIAN_KANOON_API_TOKEN).toBeUndefined();
  });

  it("rejects unsupported research source modes", () => {
    expect(() => parseServerEnv({
      ...validEnvironment,
      RESEARCH_SOURCE_MODE: "remote_web_search",
    })).toThrow();
  });

  it("rejects a non-official Indian Kanoon API origin", () => {
    expect(() =>
      parseServerEnv({
        ...validEnvironment,
        INDIAN_KANOON_API_BASE_URL: "https://example.com",
      }),
    ).toThrow();
  });

  it("rejects unsupported embedding models", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, EMBEDDING_MODEL: "other/model" }),
    ).toThrow();
  });

  it("requires chunk overlap to be smaller than the maximum chunk size", () => {
    expect(() =>
      parseServerEnv({
        ...validEnvironment,
        LEGAL_CHUNK_MAX_CHARS: "500",
        LEGAL_CHUNK_OVERLAP_CHARS: "500",
      }),
    ).toThrow();
  });

  it("requires server-only Gemini report configuration", () => {
    expect(() => parseServerEnv({ ...validEnvironment, GEMINI_API_KEY: "" })).toThrow();
    expect(() => parseServerEnv({ ...validEnvironment, REPORT_MODEL: "" })).toThrow();
  });

  it("rejects unsupported report providers", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, REPORT_PROVIDER: "groq" }),
    ).toThrow();
  });

  it("keeps report evidence limits internally consistent", () => {
    expect(() =>
      parseServerEnv({
        ...validEnvironment,
        REPORT_EVIDENCE_MAX_ITEMS: "2",
        REPORT_EVIDENCE_PER_DOCUMENT: "3",
      }),
    ).toThrow();
  });

  it("allows at most one report repair cycle", () => {
    expect(() =>
      parseServerEnv({ ...validEnvironment, REPORT_MAX_REPAIR_ATTEMPTS: "2" }),
    ).toThrow();
  });
});
