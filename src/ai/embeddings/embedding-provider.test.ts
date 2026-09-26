import { describe, expect, it } from "vitest";

import { EMBEDDING_DIMENSIONS } from "@/ai/embeddings/constants";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";

describe("TransformersJsEmbeddingProvider", () => {
  it("returns normalized plain document vectors with the approved dimensions", async () => {
    const raw = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
    raw[0] = 3;
    raw[1] = 4;
    const provider = new TransformersJsEmbeddingProvider({
      pipelineFactory: async () => async () => [raw],
    });

    const [vector] = await provider.embedDocuments(["A legal passage"]);

    expect(vector).toHaveLength(384);
    expect(vector?.[0]).toBeCloseTo(0.6);
    expect(vector?.[1]).toBeCloseTo(0.8);
    expect(vector?.every(Number.isFinite)).toBe(true);
  });

  it("uses the BGE retrieval instruction for queries but not documents", async () => {
    const inputs: string[][] = [];
    const unit = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, index) =>
      index === 0 ? 1 : 0,
    );
    const provider = new TransformersJsEmbeddingProvider({
      pipelineFactory: async () => async (texts) => {
        inputs.push(texts);
        return texts.map(() => unit);
      },
    });

    await provider.embedDocuments(["document text"]);
    await provider.embedQuery("wrongful termination");

    expect(inputs[0]).toEqual(["document text"]);
    expect(inputs[1]?.[0]).toBe(
      "Represent this sentence for searching relevant passages: wrongful termination",
    );
  });

  it("rejects malformed dimensions, non-finite values, and output-count mismatch", async () => {
    const short = new TransformersJsEmbeddingProvider({
      pipelineFactory: async () => async () => [[1, 2, 3]],
    });
    await expect(short.embedDocuments(["text"])).rejects.toMatchObject({
      code: "EMBEDDING_INVALID",
    });

    const nonFinite = new TransformersJsEmbeddingProvider({
      pipelineFactory: async () => async () => [
        Array.from({ length: EMBEDDING_DIMENSIONS }, () => Number.NaN),
      ],
    });
    await expect(nonFinite.embedDocuments(["text"])).rejects.toMatchObject({
      code: "EMBEDDING_INVALID",
    });

    const wrongCount = new TransformersJsEmbeddingProvider({
      pipelineFactory: async () => async () => [],
    });
    await expect(wrongCount.embedDocuments(["one", "two"])).rejects.toMatchObject({
      code: "EMBEDDING_INVALID",
    });
  });
});

