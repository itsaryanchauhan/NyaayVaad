import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";
import { CorpusIngestionService } from "@/services/corpus-ingestion-service";
import { IndianKanoonProvider } from "@/legal/providers/indian-kanoon-provider";
import type { LoadedCorpusDocument } from "@/legal/corpus/corpus-manifest";
import type { LegalSearchResult } from "@/legal/interfaces/legal-search-provider";
import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface ApiCorpusExpandConfig {
  searchQueries: string[];
  maxDocsPerQuery: number;
  outputDir: string;
  manifestName: string;
}

const DEFAULT_QUERIES = [
  "tenant eviction rent arrears Delhi Rent Control Act",
  "landlord tenant lease license distinction",
  "theft closure report protest further investigation CrPC",
  "maintenance wife section 125 CrPC husband income",
  "motor accident compensation third party insurance",
  "specific performance agreement sale immovable property",
  "adverse possession limitation period title suit",
  "Section 106 Transfer of Property Act",
  "Section 125 Code of Criminal Procedure",
  "CCTV evidence admissibility criminal trial",
];

async function expandCorpusFromApi() {
  const apiToken = process.env.INDIAN_KANOON_API_TOKEN;
  if (!apiToken) {
    console.error("INDIAN_KANOON_API_TOKEN environment variable is required");
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL environment variable is required");
    process.exit(1);
  }

  const config: ApiCorpusExpandConfig = {
    searchQueries: process.env.SEARCH_QUERIES?.split(",").map(q => q.trim()) ?? DEFAULT_QUERIES,
    maxDocsPerQuery: parseInt(process.env.MAX_DOCS_PER_QUERY ?? "5", 10),
    outputDir: process.env.OUTPUT_DIR ?? join(__dirname, "..", "corpus-private", `api-expansion-${new Date().toISOString().slice(0, 10)}`),
    manifestName: process.env.MANIFEST_NAME ?? "manifest.json",
  };

  console.log("=== Corpus API Expansion ===");
  console.log(`Search queries: ${config.searchQueries.length}`);
  console.log(`Max docs per query: ${config.maxDocsPerQuery}`);
  console.log(`Output directory: ${config.outputDir}`);
  console.log("");

  const provider = new IndianKanoonProvider({
    apiToken,
    baseUrl: "https://api.indiankanoon.org",
    timeoutMs: 30000,
    maxRetries: 3,
  });

  const searchResults = new Map<string, LegalSearchResult>();

  // Search for documents
  for (const query of config.searchQueries) {
    console.log(`Searching: "${query}"`);
    try {
      const results = await provider.search({ query, limit: config.maxDocsPerQuery });
      console.log(`  Found ${results.length} results`);

      for (const result of results) {
        if (!searchResults.has(result.providerDocumentId)) {
          searchResults.set(result.providerDocumentId, result);
        }
      }
    } catch (error) {
      console.error(`  Search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`\nTotal unique documents found: ${searchResults.size}`);

  // Fetch full documents
  const documentsDir = join(config.outputDir, "documents");
  await mkdir(documentsDir, { recursive: true });

  const manifestDocs: LoadedCorpusDocument[] = [];
  let fetchedCount = 0;
  let failedCount = 0;

  for (const docId of searchResults.keys()) {
    console.log(`Fetching document ${docId} (${fetchedCount + 1}/${searchResults.size})...`);
    try {
      const doc = await provider.fetchDocument(docId);
      
      // Save raw HTML
      const contentFile = `${docId}.html`;
      await writeFile(join(documentsDir, contentFile), doc.rawContent, "utf8");

      const decisionDate: string | null = doc.decisionDate
        ? (doc.decisionDate.toISOString().split("T")[0] as string)
        : null;
      const proceedingStatus: "DECIDED" | "ONGOING" | "UNKNOWN" = (doc.proceedingStatus ?? "UNKNOWN") as "DECIDED" | "ONGOING" | "UNKNOWN";
      manifestDocs.push({
        provider: "INDIAN_KANOON",
        providerDocumentId: doc.providerDocumentId,
        canonicalUrl: doc.canonicalUrl,
        title: doc.title,
        contentFile,
        contentFormat: "html",
        visibility: doc.visibility,
        court: doc.court,
        decisionDate,
        citation: doc.citation ?? null,
        caseNumber: doc.caseNumber ?? null,
        proceedingStatus,
        judges: doc.judges,
        statutes: doc.statutes,
        rawContent: doc.rawContent,
      });

      fetchedCount++;
    } catch (error) {
      console.error(`  Failed to fetch ${docId}: ${error instanceof Error ? error.message : String(error)}`);
      failedCount++;
    }
  }

  console.log(`\nFetched: ${fetchedCount}, Failed: ${failedCount}`);

  if (manifestDocs.length === 0) {
    console.log("No documents to ingest. Exiting.");
    process.exit(0);
  }

  // Write manifest
  const manifestPath = join(config.outputDir, config.manifestName);
  await writeFile(manifestPath, JSON.stringify({ version: 1, documents: manifestDocs }, null, 2), "utf8");
  console.log(`Manifest written to ${manifestPath}`);

  // Ingest into database
  console.log("\n=== Ingesting into database ===");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  const embeddingProvider = new TransformersJsEmbeddingProvider();
  const vectorRepository = new PrismaVectorRepository(prisma);
  const legalDocumentRepository = new PrismaLegalDocumentRepository(prisma);

  const ingestionService = new CorpusIngestionService({
    legalDocuments: legalDocumentRepository,
    vectors: vectorRepository,
    embeddings: embeddingProvider,
    embeddingBatchSize: 8,
    chunkConfig: { maxChars: 1800, overlapChars: 200 },
  });

  const summary = await ingestionService.ingest(manifestDocs);
  console.log(`\nIngestion summary: ${JSON.stringify(summary, null, 2)}`);

  await prisma.$disconnect();

  if (summary.failed > 0) {
    console.log("Some documents failed to ingest. Check failures above.");
    process.exit(1);
  }

  console.log("\n=== Corpus expansion complete ===");
}

expandCorpusFromApi().catch(error => {
  console.error("Corpus expansion failed:", error);
  process.exit(1);
});