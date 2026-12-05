import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { TransformersJsEmbeddingProvider } from "@/ai/embeddings/transformers-js-embedding-provider";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import { selectCorpusEvidence } from "@/legal/research/select-corpus-evidence";
import type { RetrievedEvidence } from "@/repositories/contracts";

interface BenchmarkQuery {
  id: string;
  query: string;
  topic: string;
  expectedRelevantDocIds: string[];
  expectedRelevantTitles: string[];
}

interface RetrievalResult {
  queryId: string;
  topic: string;
  query: string;
  retrieved: RetrievedEvidence[];
  retrievedDocIds: string[];
  retrievedTitles: string[];
  metrics: {
    recallAt5: number;
    recallAt10: number;
    mrr: number;
    ndcgAt10: number;
    distinctJudgments: number;
    emptyResult: boolean;
    latencyMs: number;
  };
}

interface BenchmarkSummary {
  totalQueries: number;
  avgRecallAt5: number;
  avgRecallAt10: number;
  avgMrr: number;
  avgNdcgAt10: number;
  avgDistinctJudgments: number;
  emptyResultRate: number;
  avgLatencyMs: number;
  byTopic: Record<string, {
    count: number;
    avgRecallAt5: number;
    avgRecallAt10: number;
    avgMrr: number;
    avgNdcgAt10: number;
    avgDistinctJudgments: number;
    emptyResultRate: number;
  }>;
}

const BENCHMARK_QUERIES: BenchmarkQuery[] = [
  {
    id: "tenancy-1",
    query: "tenant eviction notice period rent arrears section 106 Transfer of Property Act",
    topic: "tenancy",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Bharat Bijlee", "Pushpa Kakkar", "Modern Food", "Park Street"],
  },
  {
    id: "tenancy-2",
    query: "landlord tenant dispute rent control act lease agreement termination",
    topic: "tenancy",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Bharat Bijlee", "Sheopuri", "C.M. Beena", "Delta International"],
  },
  {
    id: "tenancy-3",
    query: "lease versus license distinction occupation charges mesne profits",
    topic: "tenancy",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Atma Ram Properties", "C.M. Beena", "Delta International"],
  },
  {
    id: "criminal-1",
    query: "theft further investigation closure report magistrate powers section 173 CrPC",
    topic: "criminal_procedure",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Kishan Lal Bansal", "Vinubhai", "Ram Phal", "Surender Kumar Sharma"],
  },
  {
    id: "criminal-2",
    query: "criminal revision petition high court interference trial court order",
    topic: "criminal_procedure",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "criminal-3",
    query: "bail cancellation conditions non-appearance witness tampering",
    topic: "criminal_procedure",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "maintenance-1",
    query: "wife maintenance section 125 CrPC husband income concealed",
    topic: "family_maintenance",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Shanti Devi", "Minu Kumari"],
  },
  {
    id: "maintenance-2",
    query: "maintenance interim order execution proceedings husband employment",
    topic: "family_maintenance",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "motor-1",
    query: "motor accident compensation third party insurance liability owner driver",
    topic: "motor_accidents",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Jeevan Diesels", "Abhinandan Jha"],
  },
  {
    id: "motor-2",
    query: "hit and run compensation solatium fund scheme 1989",
    topic: "motor_accidents",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "consumer-1",
    query: "consumer dispute deficiency service unfair trade practice compensation",
    topic: "consumer",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "employment-1",
    query: "wrongful termination industrial dispute workman compensation gratuity",
    topic: "employment",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "property-1",
    query: "specific performance agreement sale immovable property part performance",
    topic: "property_contracts",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "property-2",
    query: "adverse possession limitation period title suit evidence",
    topic: "property_contracts",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "statute-1",
    query: "Section 106 in The Transfer of Property Act 1882",
    topic: "statute",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Section 106 in The Transfer of Property Act"],
  },
  {
    id: "statute-2",
    query: "Section 125 in The Code of Criminal Procedure 1973",
    topic: "statute",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Section 125 in The Code of Criminal Procedure"],
  },
  {
    id: "statute-3",
    query: "Section 3 in The Displaced Persons (Compensation and Rehabilitation) Act 1954",
    topic: "statute",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Section 3 in The Displaced Persons"],
  },
  {
    id: "procedure-1",
    query: "closure report protest petition magistrate cognizance further investigation",
    topic: "criminal_procedure",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Pramod Kumar", "Hemendhra Reddy", "Ram Lal Narang"],
  },
  {
    id: "procedure-2",
    query: "CCTV evidence admissibility criminal trial identification accused",
    topic: "criminal_procedure",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: ["Kishan Lal Bansal", "Ram Phal", "Surender Kumar Sharma"],
  },
  {
    id: "family-1",
    query: "cruelty mental harassment divorce wife husband section 498A IPC",
    topic: "family_maintenance",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
  {
    id: "contract-1",
    query: "breach contract damages specific performance injunction relief",
    topic: "property_contracts",
    expectedRelevantDocIds: [],
    expectedRelevantTitles: [],
  },
];

async function runBenchmark() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL environment variable is required");
    process.exit(1);
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  const embeddingProvider = new TransformersJsEmbeddingProvider();
  const vectorRepository = new PrismaVectorRepository(prisma);

  const results: RetrievalResult[] = [];

  console.log(`Running retrieval benchmark with ${BENCHMARK_QUERIES.length} queries...\n`);

  for (const benchmarkQuery of BENCHMARK_QUERIES) {
    const startTime = Date.now();
    
    const queryEmbedding = await embeddingProvider.embedQuery(benchmarkQuery.query);
    
    const general = await vectorRepository.retrievePublicCorpus({ 
      queryEmbedding, 
      topK: 50 
    });
    
    const statutory = await vectorRepository.retrievePublicCorpus({ 
      queryEmbedding, 
      topK: 3, 
      kind: "STATUTE" 
    });

    const pools: RetrievedEvidence[][] = [general];
    if (statutory.length > 0) {
      const topGeneralScore = general[0]?.semanticScore ?? 1;
      const filteredStatutory = statutory.filter(
        item => item.semanticScore >= topGeneralScore - 0.15
      );
      pools.push(filteredStatutory);
    }

    const evidence = selectCorpusEvidence(pools, {
      topK: 12,
      documentLimit: 12,
      coverageWindow: 5,
    });

    const latencyMs = Date.now() - startTime;
    const retrievedDocIds = evidence.map(e => e.documentId);
    const retrievedTitles = evidence.map(e => e.title ?? "Unknown");

    const expectedTitlesLower = benchmarkQuery.expectedRelevantTitles.map(t => t.toLowerCase());
    const retrievedTitlesLower = retrievedTitles.map(t => t.toLowerCase());

    const relevantFoundAtRank: number[] = [];
    retrievedTitlesLower.forEach((title, rank) => {
      if (expectedTitlesLower.some(expected => title.includes(expected) || expected.includes(title))) {
        relevantFoundAtRank.push(rank + 1);
      }
    });

    const recallAt5 = relevantFoundAtRank.filter(r => r <= 5).length / Math.max(expectedTitlesLower.length, 1);
    const recallAt10 = relevantFoundAtRank.filter(r => r <= 10).length / Math.max(expectedTitlesLower.length, 1);

    let mrr = 0;
    if (relevantFoundAtRank.length > 0) {
      mrr = 1 / Math.min(...relevantFoundAtRank);
    }

    let dcg = 0;
    retrievedTitlesLower.forEach((title, rank) => {
      const rel = expectedTitlesLower.some(expected => title.includes(expected) || expected.includes(title)) ? 1 : 0;
      if (rel > 0 && rank < 10) {
        dcg += rel / Math.log2(rank + 2);
      }
    });
    
    const idealRel = Math.min(expectedTitlesLower.length, 10);
    let idcg = 0;
    for (let i = 0; i < idealRel; i++) {
      idcg += 1 / Math.log2(i + 2);
    }
    const ndcgAt10 = idcg > 0 ? dcg / idcg : 0;

    const distinctJudgments = new Set(retrievedDocIds).size;
    const emptyResult = evidence.length === 0;

    results.push({
      queryId: benchmarkQuery.id,
      topic: benchmarkQuery.topic,
      query: benchmarkQuery.query,
      retrieved: evidence,
      retrievedDocIds,
      retrievedTitles,
      metrics: {
        recallAt5,
        recallAt10,
        mrr,
        ndcgAt10,
        distinctJudgments,
        emptyResult,
        latencyMs,
      },
    });

    console.log(`  ${benchmarkQuery.id} (${benchmarkQuery.topic}): recall@5=${recallAt5.toFixed(2)}, recall@10=${recallAt10.toFixed(2)}, MRR=${mrr.toFixed(3)}, nDCG@10=${ndcgAt10.toFixed(3)}, distinct=${distinctJudgments}, latency=${latencyMs}ms`);
  }

  await prisma.$disconnect();

  const summary = computeSummary(results);
  printSummary(summary);
  
  const report = generateReport(results, summary);
  console.log(report);

  return { results, summary };
}

interface TopicSummary {
    count: number;
    avgRecallAt5: number;
    avgRecallAt10: number;
    avgMrr: number;
    avgNdcgAt10: number;
    avgDistinctJudgments: number;
    emptyResultRate: number;
  }

function computeSummary(results: RetrievalResult[]): BenchmarkSummary {
  const byTopic: Record<string, RetrievalResult[]> = {};
  for (const r of results) {
    const topic = r.topic ?? "unknown";
    if (!byTopic[topic]) byTopic[topic] = [];
    byTopic[topic].push(r);
  }

  const topicSummaries: Record<string, TopicSummary> = {};
  for (const [topic, topicResults] of Object.entries(byTopic)) {
    topicSummaries[topic] = {
      count: topicResults.length,
      avgRecallAt5: topicResults.reduce((s, r) => s + r.metrics.recallAt5, 0) / topicResults.length,
      avgRecallAt10: topicResults.reduce((s, r) => s + r.metrics.recallAt10, 0) / topicResults.length,
      avgMrr: topicResults.reduce((s, r) => s + r.metrics.mrr, 0) / topicResults.length,
      avgNdcgAt10: topicResults.reduce((s, r) => s + r.metrics.ndcgAt10, 0) / topicResults.length,
      avgDistinctJudgments: topicResults.reduce((s, r) => s + r.metrics.distinctJudgments, 0) / topicResults.length,
      emptyResultRate: topicResults.filter(r => r.metrics.emptyResult).length / topicResults.length,
    };
  }

  return {
    totalQueries: results.length,
    avgRecallAt5: results.reduce((s, r) => s + r.metrics.recallAt5, 0) / results.length,
    avgRecallAt10: results.reduce((s, r) => s + r.metrics.recallAt10, 0) / results.length,
    avgMrr: results.reduce((s, r) => s + r.metrics.mrr, 0) / results.length,
    avgNdcgAt10: results.reduce((s, r) => s + r.metrics.ndcgAt10, 0) / results.length,
    avgDistinctJudgments: results.reduce((s, r) => s + r.metrics.distinctJudgments, 0) / results.length,
    emptyResultRate: results.filter(r => r.metrics.emptyResult).length / results.length,
    avgLatencyMs: results.reduce((s, r) => s + r.metrics.latencyMs, 0) / results.length,
    byTopic: topicSummaries,
  };
}

function printSummary(summary: BenchmarkSummary) {
  console.log("\n=== RETRIEVAL BENCHMARK SUMMARY ===");
  console.log(`Total queries: ${summary.totalQueries}`);
  console.log(`Avg Recall@5: ${summary.avgRecallAt5.toFixed(3)}`);
  console.log(`Avg Recall@10: ${summary.avgRecallAt10.toFixed(3)}`);
  console.log(`Avg MRR: ${summary.avgMrr.toFixed(3)}`);
  console.log(`Avg nDCG@10: ${summary.avgNdcgAt10.toFixed(3)}`);
  console.log(`Avg Distinct Judgments: ${summary.avgDistinctJudgments.toFixed(1)}`);
  console.log(`Empty Result Rate: ${(summary.emptyResultRate * 100).toFixed(1)}%`);
  console.log(`Avg Latency: ${summary.avgLatencyMs.toFixed(0)}ms`);

  console.log("\n=== BY TOPIC ===");
  for (const [topic, stats] of Object.entries(summary.byTopic)) {
    console.log(`${topic} (n=${stats.count}): R@5=${stats.avgRecallAt5.toFixed(2)} R@10=${stats.avgRecallAt10.toFixed(2)} MRR=${stats.avgMrr.toFixed(3)} nDCG=${stats.avgNdcgAt10.toFixed(3)} distinct=${stats.avgDistinctJudgments.toFixed(1)} empty=${(stats.emptyResultRate*100).toFixed(0)}%`);
  }
}

function generateReport(results: RetrievalResult[], summary: BenchmarkSummary): string {
  const lines = [
    "# Retrieval Benchmark Report",
    "",
    `**Date:** ${new Date().toISOString()}`,
    `**Total Queries:** ${summary.totalQueries}`,
    `**Corpus:** 250 PUBLIC INGESTED documents, 12,844 active chunks`,
    `**Embedding Model:** Xenova/bge-small-en-v1.5 (384 dim)`,
    "",
    "## Summary Metrics",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Avg Recall@5 | ${summary.avgRecallAt5.toFixed(3)} |`,
    `| Avg Recall@10 | ${summary.avgRecallAt10.toFixed(3)} |`,
    `| Avg MRR | ${summary.avgMrr.toFixed(3)} |`,
    `| Avg nDCG@10 | ${summary.avgNdcgAt10.toFixed(3)} |`,
    `| Avg Distinct Judgments | ${summary.avgDistinctJudgments.toFixed(1)} |`,
    `| Empty Result Rate | ${(summary.emptyResultRate * 100).toFixed(1)}% |`,
    `| Avg Latency | ${summary.avgLatencyMs.toFixed(0)}ms |`,
    "",
    "## By Topic",
    "",
    "| Topic | Queries | Recall@5 | Recall@10 | MRR | nDCG@10 | Distinct Judgments | Empty Rate |",
    "|-------|---------|----------|-----------|-----|---------|-------------------|------------|",
  ];

  for (const [topic, stats] of Object.entries(summary.byTopic)) {
    lines.push(
      `| ${topic} | ${stats.count} | ${stats.avgRecallAt5.toFixed(3)} | ${stats.avgRecallAt10.toFixed(3)} | ${stats.avgMrr.toFixed(3)} | ${stats.avgNdcgAt10.toFixed(3)} | ${stats.avgDistinctJudgments.toFixed(1)} | ${(stats.emptyResultRate * 100).toFixed(1)}% |`
    );
  }

  lines.push("", "## Per-Query Results", "");
  
  for (const r of results) {
    lines.push(`### ${r.queryId} (${r.topic})`);
    lines.push(`**Query:** ${r.query}`);
    lines.push("");
    lines.push("| Rank | Document ID | Title | Score |");
    lines.push("|------|-------------|-------|-------|");
    r.retrieved.forEach((e, i) => {
      const title = e.title ?? "Unknown";
      const truncated = title.length > 60 ? title.slice(0, 57) + "..." : title;
      lines.push(`| ${i + 1} | ${e.documentId.slice(0, 8)}... | ${truncated} | ${e.semanticScore.toFixed(4)} |`);
    });
    lines.push("");
    lines.push(`**Metrics:** Recall@5=${r.metrics.recallAt5.toFixed(2)}, Recall@10=${r.metrics.recallAt10.toFixed(2)}, MRR=${r.metrics.mrr.toFixed(3)}, nDCG@10=${r.metrics.ndcgAt10.toFixed(3)}, Distinct=${r.metrics.distinctJudgments}, Latency=${r.metrics.latencyMs}ms`);
    lines.push("");
  }

  return lines.join("\n");
}

runBenchmark().catch(error => {
  console.error("Benchmark failed:", error);
  process.exit(1);
});