import { pathToFileURL } from "node:url";

import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";
import { AppError, toSafeError } from "@/domain/errors";
import { PrismaClient } from "@/generated/prisma/client";
import { loadCorpusManifest } from "@/legal/corpus/corpus-manifest";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import {
  CorpusIngestionService,
  type CorpusIngestionSummary,
} from "@/services/corpus-ingestion-service";

const operatorEnvironmentSchema = z.object({
  DIRECT_URL: z.string().url(),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(32).default(8),
  LEGAL_CHUNK_MAX_CHARS: z.coerce.number().int().min(800).max(4_000).default(1_800),
  LEGAL_CHUNK_OVERLAP_CHARS: z.coerce.number().int().min(0).max(800).default(200),
}).superRefine((environment, context) => {
  if (environment.LEGAL_CHUNK_OVERLAP_CHARS >= environment.LEGAL_CHUNK_MAX_CHARS) {
    context.addIssue({
      code: "custom",
      path: ["LEGAL_CHUNK_OVERLAP_CHARS"],
      message: "Chunk overlap must be smaller than the maximum chunk size",
    });
  }
});

export function parseCorpusCliArgs(args: string[]) {
  if (args.length !== 2 || args[0] !== "--manifest" || !args[1]?.trim()) {
    throw new AppError(
      "INVALID_INPUT",
      "Usage: npm run corpus:ingest -- --manifest <path>",
      400,
    );
  }
  return { manifestPath: args[1] };
}

interface CorpusCliDependencies {
  loadManifest(path: string): Promise<{ documents: Parameters<CorpusIngestionService["ingest"]>[0] }>;
  ingest(documents: Parameters<CorpusIngestionService["ingest"]>[0]): Promise<CorpusIngestionSummary>;
  write(line: string): void;
}

export async function runCorpusIngestion(
  dependencies: CorpusCliDependencies,
  manifestPath: string,
) {
  const manifest = await dependencies.loadManifest(manifestPath);
  const summary = await dependencies.ingest(manifest.documents);
  dependencies.write(JSON.stringify({
    total: summary.total,
    ingested: summary.ingested,
    failed: summary.failed,
    ...(summary.failures.length > 0 ? { failures: summary.failures } : {}),
  }));
  return summary.failed === 0 ? 0 : 1;
}

async function main() {
  let prisma: PrismaClient | undefined;
  try {
    const { manifestPath } = parseCorpusCliArgs(process.argv.slice(2));
    const environment = operatorEnvironmentSchema.parse(process.env);
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: environment.DIRECT_URL }),
    });
    const ingestion = new CorpusIngestionService({
      legalDocuments: new PrismaLegalDocumentRepository(prisma),
      vectors: new PrismaVectorRepository(prisma),
      embeddings: new TransformersJsEmbeddingProvider(),
      embeddingBatchSize: environment.EMBEDDING_BATCH_SIZE,
      chunkConfig: {
        maxChars: environment.LEGAL_CHUNK_MAX_CHARS,
        overlapChars: environment.LEGAL_CHUNK_OVERLAP_CHARS,
      },
    });
    process.exitCode = await runCorpusIngestion({
      loadManifest: loadCorpusManifest,
      ingest: (documents) => ingestion.ingest(documents),
      write: (line) => process.stdout.write(`${line}\n`),
    }, manifestPath);
  } catch (error) {
    const safe = toSafeError(error);
    process.stderr.write(`${JSON.stringify({ error: {
      code: safe.code,
      message: safe.message,
    } })}\n`);
    process.exitCode = 1;
  } finally {
    await prisma?.$disconnect();
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (invokedPath === import.meta.url) {
  void main();
}
