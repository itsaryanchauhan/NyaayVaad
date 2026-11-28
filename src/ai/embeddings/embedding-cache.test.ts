import { join } from "node:path";
import { tmpdir } from "node:os";

import { afterEach, describe, expect, it, vi } from "vitest";

import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";

const { pipeline } = vi.hoisted(() => ({ pipeline: vi.fn() }));
vi.mock("@huggingface/transformers", () => ({ pipeline }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("embedding model cache", () => {
  for (const vercel of ["1", undefined]) {
    it(`uses ${vercel ? "writable temporary storage on Vercel" : "the normal cache locally"}`, async () => {
      vi.stubEnv("VERCEL", vercel);
      pipeline.mockResolvedValue(async () => ({
        tolist: () => [Array.from({ length: 384 }, () => 1)],
      }));

      const vector = await new TransformersJsEmbeddingProvider().embedQuery("demo case");

      expect(vector).toHaveLength(384);
      expect(pipeline).toHaveBeenCalledWith(
        "feature-extraction",
        "Xenova/bge-small-en-v1.5",
        vercel ? { cache_dir: join(tmpdir(), "nyaayvaad-models") } : {},
      );
    });
  }
});
