import { describe, expect, it } from "vitest";

import { EMBEDDING_DIMENSIONS } from "@/ai/embeddings/constants";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";

describe.skipIf(process.env.RUN_EMBEDDING_INTEGRATION !== "1")(
  "local BGE embedding integration",
  () => {
    it("loads the actual model and produces a normalized 384-dimensional vector", async () => {
      const provider = new TransformersJsEmbeddingProvider();
      const vector = await provider.embedQuery(
        "wrongful termination without a hearing in Delhi",
      );
      const norm = Math.sqrt(
        vector.reduce((sum, value) => sum + value * value, 0),
      );

      expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(vector.every(Number.isFinite)).toBe(true);
      expect(norm).toBeCloseTo(1, 5);
    }, 180_000);
  },
);
