import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
} from "@/ai/embeddings/constants";
import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import { AppError } from "@/domain/errors";

type PipelineRunner = (texts: string[]) => Promise<unknown>;
type PipelineFactory = (model: string) => Promise<PipelineRunner>;

interface TransformersEmbeddingOptions {
  pipelineFactory?: PipelineFactory;
}

const BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

async function defaultPipelineFactory(model: string): Promise<PipelineRunner> {
  const { pipeline } = await import("@huggingface/transformers");
  const extractor = (await pipeline("feature-extraction", model, {
    ...(process.env.VERCEL === "1"
      ? { cache_dir: join(tmpdir(), "nyaayvaad-models") }
      : {}),
  })) as unknown as (
    texts: string[],
    options: { pooling: "mean"; normalize: true },
  ) => Promise<{ tolist(): unknown }>;
  return async (texts) => {
    const output = await extractor(texts, { pooling: "mean", normalize: true });
    return output.tolist();
  };
}

export class TransformersJsEmbeddingProvider implements EmbeddingProvider {
  readonly model = EMBEDDING_MODEL;
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private pipeline?: Promise<PipelineRunner>;
  private readonly pipelineFactory: PipelineFactory;

  constructor(options: TransformersEmbeddingOptions = {}) {
    this.pipelineFactory = options.pipelineFactory ?? defaultPipelineFactory;
  }

  embedDocuments(texts: string[]) {
    return this.embed(texts);
  }

  async embedQuery(text: string) {
    const [vector] = await this.embed([`${BGE_QUERY_PREFIX}${text.trim()}`]);
    if (!vector) throw this.invalid();
    return vector;
  }

  async embedQueries(texts: string[]) {
    if (texts.length === 0) return [];
    const prefixed = texts.map(t => `${BGE_QUERY_PREFIX}${t.trim()}`);
    return this.embed(prefixed);
  }

  private async embed(texts: string[]) {
    if (texts.length === 0 || texts.some((text) => !text.trim())) {
      throw this.invalid();
    }
    this.pipeline ??= this.pipelineFactory(this.model);
    const runner = await this.pipeline;
    const raw = await runner(texts);
    if (!Array.isArray(raw)) throw this.invalid();
    const rows = raw.length > 0 && typeof raw[0] === "number" ? [raw] : raw;
    if (rows.length !== texts.length) throw this.invalid();

    return rows.map((row) => {
      if (
        !Array.isArray(row) ||
        row.length !== this.dimensions ||
        !row.every((value) => typeof value === "number" && Number.isFinite(value))
      ) {
        throw this.invalid();
      }
      const norm = Math.sqrt(row.reduce((sum, value) => sum + value * value, 0));
      if (!Number.isFinite(norm) || norm === 0) throw this.invalid();
      return row.map((value) => value / norm);
    });
  }

  private invalid() {
    return new AppError(
      "EMBEDDING_INVALID",
      "The local embedding model returned an invalid vector.",
      502,
      true,
    );
  }
}
