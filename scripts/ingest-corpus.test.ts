import { describe, expect, it, vi } from "vitest";

import { parseCorpusCliArgs, runCorpusIngestion } from "./ingest-corpus";

describe("parseCorpusCliArgs", () => {
  it("requires exactly one manifest flag", () => {
    expect(() => parseCorpusCliArgs([])).toThrowError(expect.objectContaining({ code: "INVALID_INPUT" }));
    expect(() => parseCorpusCliArgs(["--unknown", "value"])).toThrowError(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    expect(parseCorpusCliArgs(["--manifest", "corpus-private/manifest.json"]))
      .toEqual({ manifestPath: "corpus-private/manifest.json" });
  });
});

describe("runCorpusIngestion", () => {
  it("prints only a safe aggregate summary and succeeds when every item is ingested", async () => {
    const write = vi.fn();
    const loadManifest = vi.fn(async () => ({ version: 1 as const, documents: [] }));
    const ingest = vi.fn(async () => ({ total: 2, ingested: 2, failed: 0, failures: [] }));

    const exitCode = await runCorpusIngestion({ loadManifest, ingest, write }, "manifest.json");

    expect(exitCode).toBe(0);
    expect(write).toHaveBeenCalledWith(JSON.stringify({ total: 2, ingested: 2, failed: 0 }));
    expect(write.mock.calls.flat().join(" ")).not.toContain("judgment body");
  });

  it("returns a non-zero exit code and safe identifiers when an item fails", async () => {
    const write = vi.fn();
    const loadManifest = vi.fn(async () => ({ version: 1 as const, documents: [] }));
    const ingest = vi.fn(async () => ({
      total: 2,
      ingested: 1,
      failed: 1,
      failures: [{ providerDocumentId: "12345", category: "EMBEDDING_INVALID" }],
    }));

    const exitCode = await runCorpusIngestion({ loadManifest, ingest, write }, "manifest.json");

    expect(exitCode).toBe(1);
    expect(write).toHaveBeenCalledWith(JSON.stringify({
      total: 2,
      ingested: 1,
      failed: 1,
      failures: [{ providerDocumentId: "12345", category: "EMBEDDING_INVALID" }],
    }));
  });
});
