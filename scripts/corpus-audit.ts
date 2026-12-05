import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";
import {
  LegalDocumentVisibility,
  LegalDocumentIngestionStatus,
} from "@/generated/prisma/enums";

interface CorpusStats {
  totalDocuments: number;
  byVisibility: Record<string, number>;
  byIngestionStatus: Record<string, number>;
  byCourt: Record<string, number>;
  byYear: Record<string, number>;
  byStatute: Record<string, number>;
  missingFields: {
    title: number;
    court: number;
    decisionDate: number;
    citation: number;
    caseNumber: number;
    judges: number;
    statutes: number;
  };
  duplicates: {
    sameProviderId: string[];
    sameContentHash: string[];
    similarTitles: Array<{ title: string; count: number; ids: string[] }>;
  };
  chunkStats: {
    totalChunks: number;
    activeChunks: number;
    inactiveChunks: number;
    documentsWithNoChunks: number;
    documentsWithMissingVectors: number;
    avgChunksPerDoc: number;
    minChunks: number;
    maxChunks: number;
  };
  coverageMatrix: Record<string, Record<string, number>>;
}

async function runCorpusAudit() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL environment variable is required");
    process.exit(1);
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  console.log("Running corpus audit...\n");

  // 1. Basic counts by visibility and ingestion status
  const visibilityCounts = await prisma.legalDocument.groupBy({
    by: ["visibility"],
    _count: { id: true },
  });

  const ingestionCounts = await prisma.legalDocument.groupBy({
    by: ["ingestionStatus"],
    _count: { id: true },
  });

  // 2. Public ingested documents - detailed analysis
  const publicDocs = await prisma.legalDocument.findMany({
    where: {
      visibility: LegalDocumentVisibility.PUBLIC,
      ingestionStatus: LegalDocumentIngestionStatus.INGESTED,
    },
    include: {
      chunks: {
        where: { active: true },
        select: {
          id: true,
          contentHash: true,
        },
      },
    },
  });

  // Count chunks with missing vectors separately
  const docIds = publicDocs.map(d => d.id);
  const missingVectorCounts = await prisma.$queryRaw<Array<{ documentId: string; missingCount: bigint }>>`
    SELECT "documentId", COUNT(*) as "missingCount"
    FROM "LegalDocumentChunk"
    WHERE "documentId" IN (${Prisma.join(docIds)})
      AND "active" = true
      AND "embedding" IS NULL
    GROUP BY "documentId"
  `;
  const missingVectorMap = new Map<string, number>();
  for (const row of missingVectorCounts) {
    missingVectorMap.set(row.documentId, Number(row.missingCount));
  }

  console.log(`Found ${publicDocs.length} PUBLIC INGESTED documents\n`);

  // 3. Missing fields analysis
  const missingFields = {
    title: 0,
    court: 0,
    decisionDate: 0,
    citation: 0,
    caseNumber: 0,
    judges: 0,
    statutes: 0,
  };

  const byCourt: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  const byStatute: Record<string, number> = {};
  const coverageMatrix: Record<string, Record<string, number>> = {};

  const contentHashes = new Map<string, string[]>();
  const providerIds = new Map<string, string[]>();
  const titleCounts = new Map<string, number>();

  let totalChunks = 0;
  let activeChunks = 0;
  let inactiveChunks = 0;
  let documentsWithNoChunks = 0;
  let documentsWithMissingVectors = 0;
  let minChunks = Infinity;
  let maxChunks = 0;

  for (const doc of publicDocs) {
    if (!doc.title) missingFields.title++;
    if (!doc.court) missingFields.court++;
    if (!doc.decisionDate) missingFields.decisionDate++;
    if (!doc.citation) missingFields.citation++;
    if (!doc.caseNumber) missingFields.caseNumber++;
    if (!doc.judges || doc.judges.length === 0) missingFields.judges++;
    if (!doc.statutes || doc.statutes.length === 0) missingFields.statutes++;

    // Court distribution
    const court = doc.court ?? "Unknown Court";
    byCourt[court] = (byCourt[court] ?? 0) + 1;

    // Year distribution
    if (doc.decisionDate) {
      const year = new Date(doc.decisionDate).getFullYear().toString();
      byYear[year] = (byYear[year] ?? 0) + 1;
    } else {
      byYear["Unknown"] = (byYear["Unknown"] ?? 0) + 1;
    }

    // Statute distribution
    if (doc.statutes && doc.statutes.length > 0) {
      for (const statute of doc.statutes) {
        byStatute[statute] = (byStatute[statute] ?? 0) + 1;
      }
    } else {
      byStatute["No statute"] = (byStatute["No statute"] ?? 0) + 1;
    }

    // Coverage matrix: court x year
    const courtKey = court.slice(0, 50);
    const yearKey = doc.decisionDate ? new Date(doc.decisionDate).getFullYear().toString() : "Unknown";
    if (!coverageMatrix[courtKey]) coverageMatrix[courtKey] = {};
    coverageMatrix[courtKey][yearKey] = (coverageMatrix[courtKey][yearKey] ?? 0) + 1;

    // Duplicate detection
    if (doc.contentHash) {
      const existing = contentHashes.get(doc.contentHash) ?? [];
      existing.push(doc.id);
      contentHashes.set(doc.contentHash, existing);
    }

    const pid = doc.providerDocumentId;
    const existingPid = providerIds.get(pid) ?? [];
    existingPid.push(doc.id);
    providerIds.set(pid, existingPid);

    // Title similarity (exact match)
    if (doc.title) {
      titleCounts.set(doc.title, (titleCounts.get(doc.title) ?? 0) + 1);
    }

    // Chunk stats
    const activeChunkCount = doc.chunks.length;
    totalChunks += activeChunkCount;
    activeChunks += activeChunkCount;

    if (activeChunkCount === 0) {
      documentsWithNoChunks++;
    }
    if ((missingVectorMap.get(doc.id) ?? 0) > 0) {
      documentsWithMissingVectors++;
    }
    minChunks = Math.min(minChunks, activeChunkCount);
    maxChunks = Math.max(maxChunks, activeChunkCount);
  }

  // Find duplicates
  const sameContentHash: string[] = [];
  for (const [hash, ids] of contentHashes) {
    if (ids.length > 1) {
      sameContentHash.push(`Hash ${hash.slice(0, 16)}...: ${ids.length} docs (${ids.join(", ")})`);
    }
  }

  const sameProviderId: string[] = [];
  for (const [pid, ids] of providerIds) {
    if (ids.length > 1) {
      sameProviderId.push(`Provider ID ${pid}: ${ids.length} docs (${ids.join(", ")})`);
    }
  }

  const similarTitles: Array<{ title: string; count: number; ids: string[] }> = [];
  for (const [title, count] of titleCounts) {
    if (count > 1) {
      // Need to get IDs for this title
      const matchingDocs = publicDocs.filter(d => d.title === title);
      similarTitles.push({
        title: title.slice(0, 100),
        count,
        ids: matchingDocs.map(d => d.id),
      });
    }
  }

  // 4. Inactive chunks count
  const inactiveChunkCount = await prisma.legalDocumentChunk.count({
    where: { active: false },
  });
  inactiveChunks = inactiveChunkCount;

  const avgChunksPerDoc = publicDocs.length > 0 ? totalChunks / publicDocs.length : 0;

  const stats: CorpusStats = {
    totalDocuments: publicDocs.length,
    byVisibility: Object.fromEntries(visibilityCounts.map(v => [v.visibility, v._count.id])),
    byIngestionStatus: Object.fromEntries(ingestionCounts.map(v => [v.ingestionStatus, v._count.id])),
    byCourt,
    byYear,
    byStatute: Object.fromEntries(
      Object.entries(byStatute).sort((a, b) => b[1] - a[1]).slice(0, 30)
    ),
    missingFields,
    duplicates: {
      sameProviderId,
      sameContentHash,
      similarTitles: similarTitles.slice(0, 20),
    },
    chunkStats: {
      totalChunks,
      activeChunks,
      inactiveChunks,
      documentsWithNoChunks,
      documentsWithMissingVectors,
      avgChunksPerDoc: Math.round(avgChunksPerDoc * 10) / 10,
      minChunks: minChunks === Infinity ? 0 : minChunks,
      maxChunks,
    },
    coverageMatrix,
  };

  await prisma.$disconnect();

  printReport(stats);
  return stats;
}

function printReport(stats: CorpusStats) {
  console.log("=== CORPUS AUDIT REPORT ===\n");
  console.log(`Total PUBLIC INGESTED documents: ${stats.totalDocuments}`);
  console.log(`Total documents (all): ${Object.values(stats.byVisibility).reduce((a, b) => a + b, 0)}`);

  console.log("\n--- By Visibility ---");
  for (const [vis, count] of Object.entries(stats.byVisibility)) {
    console.log(`  ${vis}: ${count}`);
  }

  console.log("\n--- By Ingestion Status ---");
  for (const [status, count] of Object.entries(stats.byIngestionStatus)) {
    console.log(`  ${status}: ${count}`);
  }

  console.log("\n--- Missing Fields (PUBLIC INGESTED) ---");
  for (const [field, count] of Object.entries(stats.missingFields)) {
    const pct = stats.totalDocuments > 0 ? ((count / stats.totalDocuments) * 100).toFixed(1) : "0";
    console.log(`  ${field}: ${count} (${pct}%)`);
  }

  console.log("\n--- Top 20 Courts ---");
  const sortedCourts = Object.entries(stats.byCourt).sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [court, count] of sortedCourts) {
    console.log(`  ${court}: ${count}`);
  }

  console.log("\n--- Top 20 Years ---");
  const sortedYears = Object.entries(stats.byYear).sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [year, count] of sortedYears) {
    console.log(`  ${year}: ${count}`);
  }

  console.log("\n--- Top 20 Statutes ---");
  for (const [statute, count] of Object.entries(stats.byStatute)) {
    console.log(`  ${statute}: ${count}`);
  }

  console.log("\n--- Chunk Statistics ---");
  console.log(`  Total active chunks: ${stats.chunkStats.activeChunks}`);
  console.log(`  Inactive chunks: ${stats.chunkStats.inactiveChunks}`);
  console.log(`  Documents with no chunks: ${stats.chunkStats.documentsWithNoChunks}`);
  console.log(`  Documents with missing vectors: ${stats.chunkStats.documentsWithMissingVectors}`);
  console.log(`  Avg chunks/doc: ${stats.chunkStats.avgChunksPerDoc}`);
  console.log(`  Min chunks: ${stats.chunkStats.minChunks}`);
  console.log(`  Max chunks: ${stats.chunkStats.maxChunks}`);

  console.log("\n--- Duplicate Detection ---");
  console.log(`  Same providerDocumentId: ${stats.duplicates.sameProviderId.length} groups`);
  for (const dup of stats.duplicates.sameProviderId.slice(0, 10)) {
    console.log(`    ${dup}`);
  }
  console.log(`  Same contentHash: ${stats.duplicates.sameContentHash.length} groups`);
  for (const dup of stats.duplicates.sameContentHash.slice(0, 10)) {
    console.log(`    ${dup}`);
  }
  console.log(`  Similar titles (exact match): ${stats.duplicates.similarTitles.length} groups`);
  for (const dup of stats.duplicates.similarTitles.slice(0, 10)) {
    console.log(`    "${dup.title}" (${dup.count} docs)`);
  }

  console.log("\n--- Coverage Matrix (Top 10 Courts x Years) ---");
  const topCourts = Object.entries(stats.byCourt).sort((a, b) => b[1] - a[1]).slice(0, 10);
  for (const [court] of topCourts) {
    const courtKey = court.slice(0, 50);
    const years = stats.coverageMatrix[courtKey];
    if (years) {
      const yearEntries = Object.entries(years).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const yearStr = yearEntries.map(([y, c]) => `${y}:${c}`).join(", ");
      console.log(`  ${courtKey}: ${yearStr}`);
    }
  }

  // Quality score
  const qualityIssues = [];
  if (stats.missingFields.court > stats.totalDocuments * 0.1) {
    qualityIssues.push(`High missing court rate (${stats.missingFields.court}/${stats.totalDocuments})`);
  }
  if (stats.missingFields.decisionDate > stats.totalDocuments * 0.1) {
    qualityIssues.push(`High missing date rate (${stats.missingFields.decisionDate}/${stats.totalDocuments})`);
  }
  if (stats.missingFields.citation > stats.totalDocuments * 0.2) {
    qualityIssues.push(`High missing citation rate (${stats.missingFields.citation}/${stats.totalDocuments})`);
  }
  if (stats.chunkStats.documentsWithMissingVectors > 0) {
    qualityIssues.push(`${stats.chunkStats.documentsWithMissingVectors} documents have chunks without vectors`);
  }
  if (stats.duplicates.sameContentHash.length > 0) {
    qualityIssues.push(`${stats.duplicates.sameContentHash.length} content hash duplicate groups`);
  }
  if (stats.duplicates.sameProviderId.length > 0) {
    qualityIssues.push(`${stats.duplicates.sameProviderId.length} provider ID duplicate groups`);
  }

  console.log("\n=== QUALITY ASSESSMENT ===");
  if (qualityIssues.length === 0) {
    console.log("  No major quality issues detected.");
  } else {
    console.log("  Issues found:");
    for (const issue of qualityIssues) {
      console.log(`  ⚠ ${issue}`);
    }
  }

  console.log("\n=== RECOMMENDATIONS ===");
  if (stats.missingFields.court > 0) {
    console.log("  - Backfill missing court metadata from source HTML or Indian Kanoon API");
  }
  if (stats.missingFields.decisionDate > 0) {
    console.log("  - Backfill missing decision dates");
  }
  if (stats.missingFields.citation > 0) {
    console.log("  - Add citation field extraction for proper legal citation");
  }
  if (stats.duplicates.sameContentHash.length > 0 || stats.duplicates.sameProviderId.length > 0) {
    console.log("  - Investigate and deduplicate documents with identical content hashes or provider IDs");
  }
  if (stats.chunkStats.documentsWithNoChunks > 0) {
    console.log("  - Re-ingest documents that have zero active chunks");
  }
  console.log("  - Consider adding proceeding status (DECIDED/ONGOING) for precedent validity");
  console.log("  - Add jurisdiction/court hierarchy metadata for better filtering");
}

runCorpusAudit().catch(error => {
  console.error("Audit failed:", error);
  process.exit(1);
});