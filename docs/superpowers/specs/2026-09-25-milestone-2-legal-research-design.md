# Milestone 2 Legal Research Pipeline Design

**Date:** 2026-09-25  
**Status:** Approved for implementation  
**Scope:** Durable legal research, canonical document ingestion, local embeddings, pgvector retrieval, and persisted research evidence. Final legal report generation remains deferred.

## 1. Outcome

Milestone 2 extends the existing authenticated case-intake application with a durable research pipeline:

```text
READY_FOR_RESEARCH case
  -> persisted research job
  -> structured search plan
  -> Indian Kanoon search and document fetch
  -> canonical document normalization and deduplication
  -> deterministic legal-text chunking
  -> local BGE embeddings
  -> pgvector similarity retrieval
  -> persisted, source-traceable research evidence
```

Milestone 3 will consume the CaseProfile and persisted ResearchEvidence without knowing how Indian Kanoon, parsing, chunking, embeddings, or pgvector work.

## 2. Existing Architecture Preserved

The implementation extends, rather than replaces, Milestone 1:

- Next.js App Router route handlers remain thin.
- Supabase Auth remains the identity source.
- Services own business rules and depend on repository/provider interfaces.
- Prisma repositories perform owner-scoped relational operations.
- Zod validates request input, environment configuration, AI output, and external-provider responses.
- Groq remains isolated behind `StructuredProvider` for research query generation.
- `DATABASE_URL` remains the runtime connection and `DIRECT_URL` remains the migration connection.
- PostgreSQL RLS is defence in depth only; it is not claimed to protect Prisma connections whose role has `BYPASSRLS`.

The existing weighted CaseProfile completeness calculation remains unchanged. Research state transitions are added without letting chat/profile maintenance overwrite active, failed, or completed research states.

## 3. Research Trigger and Durable Execution

`ResearchJob` in PostgreSQL is the source of truth. Next.js `after()` is only a best-effort trigger that calls the independently callable, idempotent `LegalResearchService.runJob(jobId)`.

Starting research performs a short database transaction:

1. Authenticate and owner-scope the case.
2. Require `Case.status = READY_FOR_RESEARCH` and a profile at or above the configured readiness threshold.
3. Create the case's job as `PENDING`, or return the existing active/completed job idempotently.
4. Return HTTP 202.
5. Register `runJob(jobId)` with `after()`.

The trigger may never execute. A process may restart after the 202 response. A process may crash while a job is running. Recovery therefore never depends on in-memory state:

- `POST /api/cases/:caseId/research/recover` owner-scopes the job and safely re-triggers a stranded `PENDING` job.
- A `RUNNING` job owns a database lease expressed by `leaseExpiresAt` and `leaseToken`.
- Recovery converts an expired `RUNNING` lease back to `PENDING`, records the interrupted attempt as failed, and then follows the normal atomic claim path.
- `GET /research` reports a stranded job as recoverable; it does not mutate state implicitly.
- `POST /research/retry` is accepted for `FAILED`, stranded `PENDING`, or lease-expired `RUNNING` jobs. It never bypasses claiming.

### Atomic claim

Claiming is an owner-independent internal repository operation keyed by job id. A single conditional update changes:

```text
PENDING -> RUNNING
```

and sets a new cryptographically random `leaseToken`, `leaseExpiresAt`, increments `attempts`, creates a `ResearchAttempt`, and changes the case from `READY_FOR_RESEARCH` or `RESEARCH_FAILED` to `RESEARCHING` in the same short transaction. Only one duplicate invocation can claim the job. Other invocations return a non-claimed result and perform no external work.

The lease is renewed between major stages. Completion or failure requires the same lease token, preventing an expired worker from overwriting a newer attempt.

## 4. Explicit State Machines

### Case

```text
INTAKE
  -> READY_FOR_RESEARCH
  -> RESEARCHING
     -> RESEARCH_COMPLETE
     -> RESEARCH_FAILED
        -> RESEARCHING (through retry reset plus normal claim)
```

- Creating a pending job leaves the case `READY_FOR_RESEARCH`.
- Only a successful job claim sets `RESEARCHING`.
- Successful evidence persistence sets `RESEARCH_COMPLETE`.
- A failed claimed attempt sets `RESEARCH_FAILED`.
- `CaseProfileService` may only toggle `INTAKE` and `READY_FOR_RESEARCH` while the current status is one of those intake states. It preserves every research state.
- Users cannot submit status values.

### Job

```text
PENDING -> RUNNING -> COMPLETED
                   -> FAILED
FAILED -> PENDING -> RUNNING
expired RUNNING -> PENDING -> RUNNING
```

`ResearchAttempt` is used because it materially simplifies retry history. It stores attempt number, status, error category, safe error message, start/completion timestamps, and stage. Previous attempts and their query rows remain inspectable.

## 5. Database Design

### ResearchJob

One row per case (`caseId` unique): `id`, `caseId`, `userId`, status, total attempts, current stage, safe error category/message, lease token/expiry, start/completion timestamps, and audit timestamps.

### ResearchAttempt

One row per claimed execution: `researchJobId`, sequential attempt number, status, stage, error category/message, start/completion timestamps. Unique `(researchJobId, attemptNumber)`.

### ResearchQuery

Structured query rows belong to an attempt and preserve `position`, `query`, and `purpose`. Unique `(researchAttemptId, position)`. Attempt-level `keywords` and `statutes` are stored on the attempt as PostgreSQL text arrays.

### LegalDocument

Shared canonical corpus metadata and content:

- source provider and provider document id
- canonical source URL
- visibility (`PUBLIC`, `RESTRICTED`, `UNKNOWN`)
- proceeding status (`DECIDED`, `ONGOING`, `UNKNOWN`)
- title, court, decision date, citation, case number, judges, statutes
- raw source content and normalized plain text
- current content hash and ingestion timestamps/status

Canonical identity precedence:

1. `(sourceProvider, providerDocumentId)` is authoritative and unique.
2. Repeated searches update missing/better metadata on that same row without replacing known values with null.
3. A changed content hash updates the authoritative provider document and atomically replaces its chunks after new embeddings are ready.
4. Content hash is indexed and used as a secondary duplicate signal, not as an unconditional uniqueness constraint. Two distinct provider identities are never silently merged only because their content or metadata is similar.

### CaseLegalDocument

The only user-facing bridge into the shared corpus: `caseId`, `documentId`, `researchJobId`, selection state, best search rank, matched-query count, and retrieval score. Unique `(caseId, documentId)`.

### ResearchQueryDocument

Traceable search hits: query, document, provider rank, and normalized snippet. Unique `(researchQueryId, documentId)`.

### LegalDocumentChunk

Deterministic, versioned chunks: document id, document content hash, chunk index, content, chunk content hash, active flag, character and paragraph positions, heading, embedding model, and `vector(384)`. Unique `(documentId, documentContentHash, chunkIndex)` and `(documentId, documentContentHash, contentHash)`. When provider content changes, the previous chunk version becomes inactive rather than being deleted; existing ResearchEvidence therefore remains immutable while retrieval considers only active chunks.

### ResearchResult and ResearchEvidence

`ResearchResult` is the case/job-level snapshot consumed later by Milestone 3. It stores query, candidate, selected-document, and evidence counts plus detected keywords/statutes and completion time.

Every `ResearchEvidence` row points to a `LegalDocumentChunk` and stores rank and semantic score. The relational path is always:

```text
ResearchEvidence
  -> LegalDocumentChunk
  -> LegalDocument
  -> sourceProvider + providerDocumentId + canonicalUrl
```

Evidence without this path cannot be inserted because of foreign keys and service validation.

### pgvector

The migration runs `CREATE EXTENSION IF NOT EXISTS vector` and adds a `vector(384)` column. Prisma models it as `Unsupported("vector(384)")?`. No approximate index is added for Milestone 2 because retrieval is restricted to a small set of candidate documents for one owned case. Exact cosine distance is appropriate and easier to verify.

All parameterized vector writes and similarity SQL live in `PrismaVectorRepository`. Services never construct SQL. No unsafe or string-interpolated SQL is used.

## 6. Query Generation

`ResearchQueryService` combines the CaseProfile and optional rolling summary and calls the existing `StructuredProvider`.

Strict output:

```ts
{
  queries: Array<{ query: string; purpose: string }>;
  keywords: string[];
  statutes: string[];
}
```

The schema requires three to six bounded queries, unique normalized query text, and bounded keyword/statute lists. Prompts keep system instructions separate from serialized case state. Query rows are persisted under the current attempt before search begins.

## 7. Indian Kanoon Boundary

`LegalSearchProvider` exposes only typed `search()` and `fetchDocument()` operations. `IndianKanoonProvider`:

- builds requests from the configured allow-listed API origin and validated provider document ids
- sends the server-only `Authorization: Token ...` header
- requests JSON
- validates consumed response fields with Zod
- enforces body-size and document-size limits
- uses timeouts, bounded exponential retries for network/429/5xx failures, and `Retry-After` when valid
- maps authentication, rate-limit, malformed-response, timeout, and upstream failures to safe domain errors
- never accepts arbitrary URLs from users or provider payloads for fetching

Search results create or update canonical metadata with visibility and proceeding status defaulting to `UNKNOWN`. The Indian Kanoon adapter has one explicit source policy: documents successfully returned by the official Indian Kanoon legal-document API are classified `PUBLIC`, matching the product requirement that this provider supplies publicly accessible material. No generic ingestion or metadata merge path promotes `UNKNOWN` to `PUBLIC`, and no proceeding status is inferred. Future providers must supply their own explicit access-classification policy. Only `PUBLIC` rows can be selected for retrieval.

## 8. Normalization and Deduplication

`LegalDocumentNormalizer` uses Cheerio, not regular expressions, to parse remote HTML. It removes scripts, styles, forms, navigation, adverts, and other obvious chrome. It preserves headings, numbered paragraphs, list items, block quotes, judgment/order text, and normalized whitespace as plain text blocks.

Raw provider content is stored for inspection but never rendered in the UI and never embedded directly. Normalized text and SHA-256 hashes are deterministic and independently tested.

The provider document id resolves repeated search hits to one canonical document. Content hash changes trigger re-ingestion of that canonical document without multiplying rows or chunks. Metadata merge rules fill missing fields and accept explicit newer provider values while never converting absent values into fabricated facts.

## 9. Structure-Aware Chunking

The chunker first splits normalized content into headings and paragraphs. It combines complete blocks up to `LEGAL_CHUNK_MAX_CHARS`, carries whole trailing paragraphs up to `LEGAL_CHUNK_OVERLAP_CHARS`, and only sentence/word-splits a single paragraph that exceeds the maximum.

Each chunk retains deterministic index, content hash, heading, character range, and paragraph range. Re-running the chunker with identical input and configuration produces identical chunks.

## 10. Local Embeddings

Application code depends only on:

```ts
interface EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}
```

`TransformersJsEmbeddingProvider` is the only Transformers.js-specific module. It uses `Xenova/bge-small-en-v1.5`, mean pooling, and L2 normalization. Query input uses the model's retrieval instruction prefix; document input remains unprefixed. Returned vectors must contain exactly 384 finite numbers.

`EMBEDDING_DIMENSIONS = 384` is a single shared constant imported by the provider, validation logic, and migration consistency test. Environment validation restricts Milestone 2 to the approved model so configuration cannot silently disagree with the schema.

Documents are embedded in bounded batches. Model objects and tensors never escape the provider.

## 11. Retrieval and Evidence Persistence

The retrieval input is a deterministic synthesis of issue, jurisdiction, facts, desired outcome, generated queries, statutes, and keywords. `EmbeddingProvider.embedQuery()` produces the query vector.

`VectorRepository.retrieveForCase()` performs exact cosine search and enforces all of these predicates in SQL:

- owned case id and user id
- selected `CaseLegalDocument` relation
- `LegalDocument.visibility = PUBLIC`
- chunk embedding is present

The service receives typed rows with chunk/document/source/citation metadata. It validates traceability, ranks them, and atomically replaces only the current result/evidence snapshot after the complete retrieval succeeds. Failed attempts leave prior successful evidence and valid canonical corpus data intact.

Semantic retrieval is the Milestone 2 finish line. Hybrid lexical scoring is deliberately deferred.

## 12. Orchestration Stages and Failure Semantics

`LegalResearchService.runJob(jobId)` performs:

1. atomic claim and attempt creation
2. owned case/profile load
3. structured query generation and persistence
4. bounded Indian Kanoon search
5. canonical candidate upsert and query-hit persistence
6. deterministic candidate selection
7. bounded document fetch and normalization
8. chunking and batched local embedding
9. atomic document/chunk commit per document
10. case-scoped semantic retrieval
11. atomic result/evidence completion

The lease is renewed between stages. Slow external calls are never inside database transactions. A lease-lost worker stops without overwriting state. A stage failure records a safe category/message on the attempt and job and sets the case to `RESEARCH_FAILED` only when the failing worker still owns the lease.

Partial canonical documents and fully committed chunks remain reusable. Fully generated embeddings are committed as a new active chunk version in one short transaction; previous versions become inactive rather than being deleted. Incomplete replacement chunks never become visible because their commit is transactional.

## 13. API and UI

Routes:

```text
POST /api/cases/:caseId/research
GET  /api/cases/:caseId/research
POST /api/cases/:caseId/research/retry
POST /api/cases/:caseId/research/recover
```

Every route authenticates, parses the case id, verifies ownership through services, and returns safe errors. No route accepts `userId`, status, provider ids, or URLs from the client. There is no arbitrary legal-document endpoint.

The case workspace adds a compact research panel showing ready, pending, researching, failed/recoverable, and completed states; query/candidate/selection/evidence counts; and selected case titles/citations. It never renders raw HTML, embeddings, prompts, or model responses.

## 14. RLS and Corpus Authorization

User-specific tables receive ownership policies following `ResearchJob.userId` or their case/job relations.

`LegalDocument` and `LegalDocumentChunk` are default-deny for direct Supabase client access. They receive no broad authenticated select policy. Canonical corpus reads occur only through server repositories that start from an authenticated owned case and join through `CaseLegalDocument`.

Application-layer authorization remains mandatory for all Prisma paths because the runtime database role may bypass RLS.

## 15. Observability

A small `ResearchLogger` boundary emits structured JSON events containing job id, case id, attempt number, stage, provider, duration, retry count, and document counts. It excludes tokens, credentials, conversation content, raw/normalized judgments, queries where avoidable, and embeddings. Tests use a no-op or recording logger.

## 16. Configuration

New server-only or bounded variables:

- `INDIAN_KANOON_API_TOKEN` (required secret)
- `INDIAN_KANOON_API_BASE_URL` (default and allow-listed to the official HTTPS API origin)
- `INDIAN_KANOON_TIMEOUT_MS`
- `INDIAN_KANOON_MAX_RETRIES`
- `RESEARCH_SEARCH_CONCURRENCY`
- `RESEARCH_FETCH_CONCURRENCY`
- `RESEARCH_RESULTS_PER_QUERY`
- `RESEARCH_SELECTED_DOCUMENT_LIMIT`
- `RESEARCH_JOB_LEASE_SECONDS`
- `EMBEDDING_MODEL` (restricted to `Xenova/bge-small-en-v1.5`)
- `EMBEDDING_BATCH_SIZE`
- `LEGAL_CHUNK_MAX_CHARS`
- `LEGAL_CHUNK_OVERLAP_CHARS`
- `RETRIEVAL_TOP_K`

Secrets have no defaults. Numeric defaults are bounded and cross-field relationships are validated.

## 17. Verification Strategy

Automated tests preserve all 38 Milestone 1 tests and add coverage for:

- query-plan validation
- explicit case/job state transitions
- atomic duplicate claim behavior
- stranded pending recovery
- stale running lease recovery
- retry attempt history
- cross-user research denial
- provider success, empty results, 429, timeout, malformed response, and fetch failure
- deterministic normalization, hashing, chunking, and oversized paragraphs
- provider-first canonical deduplication and metadata merge
- embedding dimensionality and finite-value validation
- restricted and unknown visibility exclusion
- traceable evidence persistence
- orchestration partial failure and lease loss
- UI research states

Database verification applies migrations to local PostgreSQL with pgvector, checks constraints/RLS/cascades, inserts known vectors, and executes real cosine retrieval. Local embedding verification downloads/loads the approved BGE model and confirms an observed 384-dimensional normalized vector when network and disk allow. Indian Kanoon live smoke testing occurs only when a real token is present.

## 18. Explicitly Deferred

- Gemini and any other final report provider
- generated legal conclusions, opinions, or advice
- citation claim verification
- report citation rendering
- PDF generation
- Redis, BullMQ, and dedicated/distributed workers
- hybrid retrieval
- uploads, OCR, and arbitrary document ingestion
- Elasticsearch or a separate vector database
- billing, administration, collaboration, and research-again workflows
