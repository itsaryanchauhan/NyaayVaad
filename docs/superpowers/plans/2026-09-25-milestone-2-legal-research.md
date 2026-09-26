# Milestone 2 Legal Research Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend a `READY_FOR_RESEARCH` case into a durable, retryable Indian Kanoon ingestion and pgvector retrieval pipeline that persists source-traceable research evidence.

**Architecture:** PostgreSQL owns job and lease state; Next.js `after()` is only a trigger for an independently callable `LegalResearchService.runJob(jobId)`. Provider-neutral query, legal-search, embedding, normalization, chunking, repository, and retrieval boundaries preserve the existing route-service-repository architecture.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7, PostgreSQL with pgvector, Zod, Groq through `StructuredProvider`, Indian Kanoon HTTP API, Cheerio, Transformers.js with `Xenova/bge-small-en-v1.5`, Vitest.

**Spec:** `docs/superpowers/specs/2026-09-25-milestone-2-legal-research-design.md`

## Global Constraints

- Preserve all Milestone 1 behavior and all 38 existing tests.
- `ResearchJob` is durable truth; `after()` is never described as durable execution.
- Only an atomic `PENDING -> RUNNING` claim may set a case to `RESEARCHING`.
- Completion and failure writes require the active lease token.
- `RESEARCH_COMPLETE` cannot be overwritten by CaseProfile maintenance.
- Corpus access begins from an authenticated owned case and joins through `CaseLegalDocument`.
- Only `PUBLIC` documents can enter retrieval; `UNKNOWN` and `RESTRICTED` are excluded.
- Canonical identity is `(sourceProvider, providerDocumentId)`; hashes are secondary signals.
- Embedding dimensions are exactly 384 and centralized in one constant.
- Vector SQL is parameterized and confined to one repository.
- No Gemini, reports, advice, citation verification, PDFs, Redis, BullMQ, workers, hybrid retrieval, uploads, OCR, or separate vector database.
- This workspace has no Git metadata, so the commit checkpoints below are verification checkpoints rather than executable commits.

## Review Focus

- A duplicate `runJob()` call must lose the conditional claim and make zero provider calls; Task 5 tests this.
- A worker whose lease expired during a slow stage must not complete or fail a newer attempt; Task 5 tests lease-token guards.
- A provider metadata refresh with missing fields must not erase canonical metadata or merge different provider ids; Task 7 tests this.
- Retrieval must exclude `UNKNOWN` and `RESTRICTED` documents in SQL, not only in services; Tasks 9 and 13 test this.
- Failed replacement ingestion must retain the previous complete chunk set and evidence snapshot; Tasks 8 and 10 test transactional boundaries.

---

### Task 1: Dependencies, environment contract, and embedding constant

**Files:**
- Modify: `package.json`
- Modify: `.env.example`
- Modify: `src/lib/env/server.ts`
- Modify: `src/lib/env/server.test.ts`
- Create: `src/ai/embeddings/constants.ts`

**Interfaces:**
- Produces: `EMBEDDING_DIMENSIONS = 384`, validated Milestone 2 server configuration.

- [ ] **Step 1: Add failing environment tests**

```ts
expect(parseServerEnv(researchEnvironment).EMBEDDING_MODEL)
  .toBe("Xenova/bge-small-en-v1.5");
expect(() => parseServerEnv({
  ...researchEnvironment,
  LEGAL_CHUNK_MAX_CHARS: "500",
  LEGAL_CHUNK_OVERLAP_CHARS: "500",
})).toThrow();
```

- [ ] **Step 2: Verify the new tests fail**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/lib/env/server.test.ts`

- [ ] **Step 3: Install `cheerio` and `@huggingface/transformers`, add the constant, and extend Zod configuration**

```ts
export const EMBEDDING_MODEL = "Xenova/bge-small-en-v1.5" as const;
export const EMBEDDING_DIMENSIONS = 384 as const;
```

Validate a required `INDIAN_KANOON_API_TOKEN`, official HTTPS base URL, bounded timeouts/retries/concurrency/counts, lease duration, approved embedding model, batch size, chunk sizes, and top K. Require overlap below maximum chunk size.

- [ ] **Step 4: Document exact variables and verify tests pass**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/lib/env/server.test.ts`

### Task 2: Domain research schemas and explicit state machine

**Files:**
- Create: `src/domain/research.ts`
- Create: `src/domain/research.test.ts`
- Modify: `src/domain/case-profile.ts`
- Modify: `src/services/case-profile-service.ts`
- Modify: `src/services/case-profile-service.test.ts`
- Modify: `src/repositories/contracts.ts`

**Interfaces:**
- Produces: `researchPlanSchema`, research status types, `canStartResearch`, and intake-status preservation.

- [ ] **Step 1: Write failing domain and profile-preservation tests**

```ts
expect(researchPlanSchema.safeParse({
  queries: [{ query: "one", purpose: "too few" }],
  keywords: [],
  statutes: [],
}).success).toBe(false);

expect(statuses).toEqual(["RESEARCH_COMPLETE"]);
```

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/domain/research.test.ts src/services/case-profile-service.test.ts`

- [ ] **Step 3: Implement strict schemas and status rules**

```ts
export type CaseStatusValue =
  | "INTAKE" | "READY_FOR_RESEARCH" | "RESEARCHING"
  | "RESEARCH_COMPLETE" | "RESEARCH_FAILED";

export function profileMaintainedStatus(
  current: CaseStatusValue,
  complete: boolean,
): CaseStatusValue {
  if (current !== "INTAKE" && current !== "READY_FOR_RESEARCH") return current;
  return complete ? "READY_FOR_RESEARCH" : "INTAKE";
}
```

- [ ] **Step 4: Verify GREEN and the original CaseProfile tests**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/domain/case-profile.test.ts src/domain/research.test.ts src/services/case-profile-service.test.ts`

### Task 3: Prisma schema and pgvector migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260925000000_milestone_2_research/migration.sql`
- Create: `src/repositories/prisma/migration-contract.test.ts`

**Interfaces:**
- Produces: generated Prisma models/enums and SQL constraints/RLS policies described by the design.

- [ ] **Step 1: Write a failing migration contract test**

```ts
expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS vector');
expect(sql).toContain('"embedding" vector(384)');
expect(sql).toContain('UNIQUE ("sourceProvider", "providerDocumentId")');
expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
```

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/migration-contract.test.ts`

- [ ] **Step 3: Add enums and normalized models**

Add `RESEARCHING`, `RESEARCH_COMPLETE`, and `RESEARCH_FAILED`; job/attempt/query/corpus/chunk/result/evidence models; authoritative provider identity constraint; relation uniqueness; cascades that never delete shared LegalDocument rows when a case is deleted; and `Unsupported("vector(384)")?`.

- [ ] **Step 4: Write SQL extension, constraints, and RLS**

Enable pgvector. Add checks for attempts, ranks, scores, and lease fields. Add owner-following policies to research tables and default-deny corpus tables by enabling RLS without an authenticated select policy.

- [ ] **Step 5: Generate, validate, and run the contract test**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:generate && PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:validate && PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/migration-contract.test.ts`

### Task 4: Research repository contracts and Prisma job lease operations

**Files:**
- Modify: `src/repositories/contracts.ts`
- Create: `src/repositories/prisma/research-repository.ts`
- Create: `src/repositories/prisma/research-repository.test.ts`

**Interfaces:**
- Produces: `ResearchRepository.startOwned`, `getOwned`, `claim`, `renewLease`, `recoverOwned`, `recordQueries`, `markFailed`, and `complete`.

- [ ] **Step 1: Write failing repository-facing state tests with a transaction-shaped fake**

```ts
await expect(repository.startOwned(otherUser, caseId, threshold))
  .rejects.toMatchObject({ code: "NOT_FOUND" });
expect(await repository.claim(jobId, token, expiresAt)).toMatchObject({ claimed: true });
expect(await repository.claim(jobId, anotherToken, expiresAt)).toMatchObject({ claimed: false });
```

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/research-repository.test.ts`

- [ ] **Step 3: Implement short transactional operations**

Use `updateMany` conditions for claim and lease-token guards. Start verifies `case.userId`, readiness status, and completeness. Claim increments attempts, creates the attempt, and updates the case only when the job transition succeeds. Recovery records an expired attempt before resetting to `PENDING`.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/research-repository.test.ts`

### Task 5: Research job service and duplicate/stale recovery behavior

**Files:**
- Create: `src/services/research-job-service.ts`
- Create: `src/services/research-job-service.test.ts`

**Interfaces:**
- Produces: owner-scoped `start`, `get`, `retry`, `recover`, and internal `claimForRun` methods.

- [ ] **Step 1: Write failing tests for start readiness, duplicate invocation, retry, and stale recovery**

```ts
await expect(service.start(userId, intakeCaseId)).rejects.toMatchObject({
  code: "CASE_NOT_READY",
});
expect((await Promise.all([
  service.claimForRun(jobId),
  service.claimForRun(jobId),
])).filter((claim) => claim.claimed)).toHaveLength(1);
expect((await service.recover(userId, caseId)).status).toBe("PENDING");
```

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services/research-job-service.test.ts`

- [ ] **Step 3: Implement explicit state transitions and lease generation**

Use `crypto.randomUUID()` for lease tokens and injected clock/lease duration for deterministic tests. Retry and recovery only reset to `PENDING`; they never set `RESEARCHING`.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services/research-job-service.test.ts`

### Task 6: Query generation service and prompts

**Files:**
- Create: `src/ai/prompts/research-queries.ts`
- Create: `src/services/research-query-service.ts`
- Create: `src/services/research-query-service.test.ts`

**Interfaces:**
- Consumes: `StructuredProvider`, owned CaseProfile, optional summary.
- Produces: validated `ResearchPlan` and persisted attempt queries.

- [ ] **Step 1: Write failing tests for structured validation and serialized state separation**

```ts
const plan = await service.generate(profile, "Earlier summary");
expect(plan.queries).toHaveLength(3);
expect(captured.system).not.toContain(profile.facts!);
expect(captured.prompt).toContain(JSON.stringify(profile.facts));
```

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services/research-query-service.test.ts`

- [ ] **Step 3: Implement prompt builder and provider-neutral service**

Deduplicate normalized queries after Zod parsing and reject a result that falls below three distinct queries.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services/research-query-service.test.ts`

### Task 7: Indian Kanoon provider, normalization, and canonical metadata merge

**Files:**
- Create: `src/legal/interfaces/legal-search-provider.ts`
- Create: `src/legal/providers/indian-kanoon-provider.ts`
- Create: `src/legal/providers/indian-kanoon-provider.test.ts`
- Create: `src/legal/documents/normalize-document.ts`
- Create: `src/legal/documents/normalize-document.test.ts`
- Create: `src/legal/documents/canonical-document.ts`
- Create: `src/legal/documents/canonical-document.test.ts`
- Create: `src/lib/async/retry.ts`
- Create: `src/lib/async/map-with-concurrency.ts`

**Interfaces:**
- Produces: typed `LegalSearchProvider`, normalized document input, deterministic hash, canonical metadata merge.

- [ ] **Step 1: Write failing provider tests**

Cover successful search/fetch, empty results, malformed JSON, 429 with retry, timeout, 403, and failed document fetch. Assert requests only target the configured origin and validated numeric document ids.

- [ ] **Step 2: Write failing normalizer and deduplication tests**

```ts
expect(normalizeLegalHtml(html).content).not.toContain("Advertisement");
expect(normalizeLegalHtml(html).content).toContain("12. The appeal is allowed.");
expect(mergeCanonicalMetadata(existing, sparseRefresh).court).toBe(existing.court);
expect(canonicalIdentity("INDIAN_KANOON", "123")).not.toBe(
  canonicalIdentity("INDIAN_KANOON", "124"),
);
```

- [ ] **Step 3: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/legal`

- [ ] **Step 4: Implement bounded retry/concurrency, Zod provider parsing, Cheerio normalization, and source-first identity**

Classify successful official Indian Kanoon documents as `PUBLIC`; leave proceeding status `UNKNOWN`. Strip unsafe HTML to deterministic plain text and hash normalized content with SHA-256.

- [ ] **Step 5: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/legal`

### Task 8: Deterministic legal chunking and local embedding provider

**Files:**
- Create: `src/legal/documents/chunk-document.ts`
- Create: `src/legal/documents/chunk-document.test.ts`
- Create: `src/ai/embeddings/embedding-provider.ts`
- Create: `src/ai/embeddings/transformers-js-embedding-provider.ts`
- Create: `src/ai/embeddings/embedding-provider.test.ts`

**Interfaces:**
- Produces: deterministic `LegalDocumentChunkInput[]`, replaceable `EmbeddingProvider`, validated 384-element vectors.

- [ ] **Step 1: Write failing chunk edge-case tests**

Test headings, numbered paragraphs, deterministic overlap, oversized paragraph splitting, stable hashes, empty content rejection, and max-size enforcement.

- [ ] **Step 2: Write failing embedding validation tests with an injected pipeline**

```ts
await expect(provider.embedDocuments(["text"])).rejects.toMatchObject({
  code: "EMBEDDING_INVALID",
});
expect((await provider.embedQuery("query"))[0]).toBeTypeOf("number");
expect(capturedQuery).toMatch(/^Represent this sentence for searching relevant passages:/);
```

- [ ] **Step 3: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/legal/documents/chunk-document.test.ts src/ai/embeddings/embedding-provider.test.ts`

- [ ] **Step 4: Implement structure-aware chunks and isolated Transformers.js provider**

Use mean pooling and normalization, flatten tensors inside the adapter, and validate length and finite values before returning plain `number[][]`.

- [ ] **Step 5: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/legal/documents/chunk-document.test.ts src/ai/embeddings/embedding-provider.test.ts`

### Task 9: Canonical corpus repository and focused pgvector repository

**Files:**
- Create: `src/repositories/prisma/legal-document-repository.ts`
- Create: `src/repositories/prisma/vector-repository.ts`
- Create: `src/repositories/prisma/vector-repository.test.ts`
- Modify: `src/repositories/contracts.ts`

**Interfaces:**
- Produces: canonical upsert/search-hit/link methods and `VectorRepository.replaceChunks` / `retrieveForCase`.

- [ ] **Step 1: Write failing typed-boundary tests**

Assert authoritative provider upsert, relation idempotency, transactional replacement shape, vector dimension rejection, owner id propagation, and visibility predicates in the parameterized query boundary.

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/vector-repository.test.ts`

- [ ] **Step 3: Implement normal Prisma corpus operations and isolated vector SQL**

```ts
interface VectorRepository {
  replaceChunks(document: IngestedDocumentCommit): Promise<void>;
  retrieveForCase(input: OwnedVectorSearch): Promise<RetrievedEvidence[]>;
}
```

Use Prisma tagged-template `$executeRaw`/`$queryRaw`. Insert vector values by binding their validated string representation and casting the bound parameter to `vector`; never interpolate SQL syntax or identifiers.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/repositories/prisma/vector-repository.test.ts`

### Task 10: Idempotent legal research orchestration

**Files:**
- Create: `src/services/legal-research-service.ts`
- Create: `src/services/legal-research-service.test.ts`
- Create: `src/lib/observability/research-logger.ts`

**Interfaces:**
- Consumes: job/query/corpus/vector repositories, LegalSearchProvider, EmbeddingProvider, normalizer, chunker.
- Produces: independently callable `runJob(jobId): Promise<RunJobResult>`.

- [ ] **Step 1: Write failing orchestration tests**

Cover complete flow, duplicate non-claim doing no work, empty search completion, mid-fetch failure, malformed embedding failure, lease loss, prior corpus retention, restricted/unknown exclusion delegated to retrieval, and traceable evidence completion.

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services/legal-research-service.test.ts`

- [ ] **Step 3: Implement stage-by-stage orchestration with lease renewal**

```ts
async runJob(jobId: string): Promise<RunJobResult> {
  const claim = await this.jobs.claimForRun(jobId);
  if (!claim.claimed) return { outcome: "NOT_CLAIMED" };
  // generate -> search -> select -> fetch -> normalize -> chunk -> embed
  // -> vector retrieval -> atomic evidence completion
}
```

Catch failures once, map to a safe category, and call lease-token-guarded `markFailed`. Do not remove committed canonical corpus data or an earlier result snapshot.

- [ ] **Step 4: Verify GREEN and all service tests**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/services`

### Task 11: Service container, authenticated research APIs, and `after()` trigger

**Files:**
- Modify: `src/services/container.ts`
- Create: `src/app/api/cases/[caseId]/research/route.ts`
- Create: `src/app/api/cases/[caseId]/research/retry/route.ts`
- Create: `src/app/api/cases/[caseId]/research/recover/route.ts`
- Create: `src/app/api/cases/[caseId]/research/route.test.ts`

**Interfaces:**
- Produces: authenticated start/get/retry/recover API; `after()` only calls `runJob(jobId)`.

- [ ] **Step 1: Write failing route-contract tests**

Assert authentication, UUID validation, ownership propagation, 202 response, no client-supplied user/status/url fields, and registration of the returned job id with the trigger callback.

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- 'src/app/api/cases/[caseId]/research/route.test.ts'`

- [ ] **Step 3: Wire providers/repositories/services and thin routes**

Catch background promise failures in the trigger callback and emit only structured safe logs. The route response does not wait for orchestration.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- 'src/app/api/cases/[caseId]/research/route.test.ts'`

### Task 12: Minimal research workspace UI

**Files:**
- Create: `src/components/research/research-panel.tsx`
- Create: `src/components/research/research-panel.test.tsx`
- Modify: `src/components/chat/case-workspace.tsx`
- Modify: `src/components/chat/case-workspace.test.tsx`
- Modify: `src/components/cases/case-profile-panel.tsx`
- Modify: `src/app/cases/[caseId]/page.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Produces: ready/start, pending, running, failed/recoverable, and completed research states with polling.

- [ ] **Step 1: Write failing UI tests**

Test start button readiness, disabled duplicate starts, pending/running polling, failure retry, recover action, completed counts/titles, and absence of raw HTML/embedding output.

- [ ] **Step 2: Verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/components/research/research-panel.test.tsx src/components/chat/case-workspace.test.tsx`

- [ ] **Step 3: Implement the compact panel using the existing visual system**

Keep chat behavior unchanged. Poll only while pending/running, stop on terminal state/unmount, and render safe result summaries.

- [ ] **Step 4: Verify GREEN**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run -- src/components/research/research-panel.test.tsx src/components/chat/case-workspace.test.tsx`

### Task 13: Documentation and complete local verification

**Files:**
- Modify: `README.md`
- Create: `scripts/verify-research-flow.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: reproducible setup, live-smoke instructions, and a mock-provider end-to-end verification entrypoint.

- [ ] **Step 1: Document architecture, status lifecycle, recovery, models, provider setup, local model cache, pgvector, security, tests, and live smoke procedure**

Include a Mermaid pipeline diagram and clearly distinguish mocked tests, local PostgreSQL/pgvector execution, actual BGE inference, and credentialed Indian Kanoon calls.

- [ ] **Step 2: Add a deterministic verification script**

The script creates a ready owned case in a configured test database, runs `LegalResearchService` with fixture search/fetch providers and the real repository/vector layer, asserts `RESEARCH_COMPLETE`, verifies traceable evidence, and cleans up only its generated case/user rows.

- [ ] **Step 3: Run full static and automated gates under Node 22**

Run:

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:generate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:validate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run typecheck
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:run
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run build
```

- [ ] **Step 4: Apply migrations to local PostgreSQL with pgvector and execute real vector retrieval**

Create an isolated database, run `npm run db:migrate`, insert known 384-dimensional vectors through `PrismaVectorRepository`, and assert cosine ordering plus exclusion of `UNKNOWN`/`RESTRICTED` rows.

- [ ] **Step 5: Run actual local BGE inference**

Load `Xenova/bge-small-en-v1.5`, generate one document and query embedding, record observed dimensions and finite normalized output.

- [ ] **Step 6: Run a credentialed Indian Kanoon smoke test only if `INDIAN_KANOON_API_TOKEN` is present**

Execute one narrow search and fetch at most one document. If the token or network is unavailable, report this as unverified rather than substituting a mock claim.

- [ ] **Step 7: Start the production build and probe the application**

Run `npm run start -- -p 3099`, verify `/` and `/login` return HTTP 200, and stop the process.
