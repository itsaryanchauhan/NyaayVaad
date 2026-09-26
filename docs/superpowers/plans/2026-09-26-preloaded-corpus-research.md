# Preloaded Corpus Research Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an operator ingest saved Indian Kanoon judgments from a laptop into the shared pgvector corpus and let deployed cases complete research from that corpus without a live Indian Kanoon credential.

**Architecture:** A versioned local-only manifest feeds a reusable `CorpusIngestionService` that reuses the current normalization, chunking, embedding, canonical-document, and vector repository boundaries. `LegalResearchService` selects either the existing live provider path or a new preloaded-corpus path, while preserving the same durable claim/lease/result/evidence lifecycle.

**Tech Stack:** Next.js 16, strict TypeScript, Zod 4, Prisma 7, PostgreSQL/pgvector, Transformers.js BGE small, Vitest.

**Spec:** `docs/superpowers/specs/2026-09-26-deployable-prototype-corpus-design.md`

## Global Constraints

- Preserve all Milestones 1–3 behavior and existing tests.
- `ResearchJob` remains the durable source of truth; `after()` remains only a trigger.
- Only `PUBLIC`, `INGESTED`, active corpus chunks may enter normal retrieval.
- Shared corpus records have no user-facing CRUD route.
- All pgvector SQL remains parameterized inside `PrismaVectorRepository`.
- Canonical identity remains `(sourceProvider, providerDocumentId)`; content hash controls content versions, not document identity.
- Document embeddings and deployed query embeddings both use `Xenova/bge-small-en-v1.5` at 384 dimensions.
- Local manifests and downloaded judgments are private operator inputs and must not be committed.
- Do not add Redis, BullMQ, scheduled workers, hybrid retrieval, OCR, uploads, or another vector database.

## Review Focus

- A manifest symlink or `../` path must not escape the manifest directory; Task 1 pins both cases.
- A previously `RESTRICTED` document must not become `PUBLIC` after a later manifest import; Task 2 pins metadata precedence.
- A corpus-mode deployment without `INDIAN_KANOON_API_TOKEN` must validate and construct services; Task 6 pins conditional environment behavior.
- Empty eligible corpus results must complete research with zero evidence without fabricating a report source; Task 5 pins this.
- A lease lost after global retrieval but before linking/completion must not create case evidence; Task 5 pins the renewal boundary.

---

### Task 1: Versioned Operator Manifest and Safe Local File Loading

**Files:**
- Create: `src/legal/corpus/corpus-manifest.ts`
- Create: `src/legal/corpus/corpus-manifest.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: Node `path`, `fs/promises`, Zod.
- Produces: `corpusManifestSchema`, `CorpusManifest`, `LoadedCorpusDocument`, and `loadCorpusManifest(manifestPath, options?)`.

- [ ] **Step 1: Write failing schema and path-security tests**

Cover valid HTML/text entries, unknown version, invalid Indian Kanoon canonical URL, remote content value, `../` traversal, symlink escape, duplicate provider ids, invalid enum/date, and maximum byte size. Use a temporary directory and assert `AppError` code `CORPUS_MANIFEST_INVALID` or `CORPUS_FILE_INVALID`.

```ts
await expect(loadCorpusManifest(manifestPath)).resolves.toEqual({
  version: 1,
  documents: [expect.objectContaining({
    providerDocumentId: "12345",
    rawContent: "<p>Judgment</p>",
  })],
});
await expect(loadCorpusManifest(traversalManifest)).rejects.toMatchObject({
  code: "CORPUS_FILE_INVALID",
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `npm run test:run -- src/legal/corpus/corpus-manifest.test.ts`

Expected: FAIL because the manifest module does not exist.

- [ ] **Step 3: Implement strict schemas and canonical path checks**

Implement a strict discriminated entry schema with `contentFormat: "html" | "text"`, explicit `visibility`, and nullable optional metadata. Resolve `realpath(manifestDirectory)` and `realpath(contentFile)`, then require the file path to be either the directory itself or start with `${directory}${path.sep}`. Reject files larger than a small exported default such as 10 MiB before reading their full body.

```ts
export interface LoadedCorpusDocument extends CorpusManifestDocument {
  rawContent: string;
}

export async function loadCorpusManifest(
  manifestPath: string,
  options: { maxFileBytes?: number } = {},
): Promise<{ version: 1; documents: LoadedCorpusDocument[] }>;
```

Add `/corpus-private/` to `.gitignore` as the documented default operator directory.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `npm run test:run -- src/legal/corpus/corpus-manifest.test.ts`

Expected: all manifest tests PASS.

- [ ] **Step 5: Commit**

```bash
git add .gitignore src/legal/corpus/corpus-manifest.ts src/legal/corpus/corpus-manifest.test.ts
git commit -m "feat: validate local legal corpus manifests"
```

### Task 2: Canonical Corpus Metadata Upsert

**Files:**
- Modify: `src/repositories/contracts.ts`
- Modify: `src/repositories/prisma/legal-document-repository.ts`
- Modify: `src/legal/documents/canonical-document.test.ts`
- Create: `src/repositories/prisma/legal-document-repository.test.ts`

**Interfaces:**
- Consumes: validated manifest metadata and existing `mergeCanonicalMetadata`.
- Produces: `LegalDocumentRepository.upsertCorpusDocumentMetadata(input): Promise<LegalDocumentRecord>`.

- [ ] **Step 1: Write failing repository tests**

Use a mocked Prisma transaction to prove stable provider identity is used, repeated imports update the same row, better nullable metadata is accepted, `RESTRICTED` cannot be weakened, and similar titles do not merge different provider ids.

```ts
await repository.upsertCorpusDocumentMetadata({
  sourceProvider: "INDIAN_KANOON",
  providerDocumentId: "12345",
  canonicalUrl: "https://indiankanoon.org/doc/12345/",
  title: "A v. B",
  visibility: "PUBLIC",
  proceedingStatus: "UNKNOWN",
  court: null,
  decisionDate: null,
  citation: null,
  caseNumber: null,
  judges: [],
  statutes: [],
});
expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
  where: { sourceProvider_providerDocumentId: expect.any(Object) },
}));
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `npm run test:run -- src/repositories/prisma/legal-document-repository.test.ts src/legal/documents/canonical-document.test.ts`

Expected: FAIL because the contract/method is absent.

- [ ] **Step 3: Add the typed repository method and implementation**

Define `CorpusDocumentMetadataInput` in `contracts.ts`. Implement the upsert in one short Prisma transaction, using `LegalSourceProvider[input.sourceProvider]` and the current merge function. Do not accept raw content or embeddings in this method.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test:run -- src/repositories/prisma/legal-document-repository.test.ts src/legal/documents/canonical-document.test.ts`

Run: `npm run typecheck`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/repositories/contracts.ts src/repositories/prisma/legal-document-repository.ts src/repositories/prisma/legal-document-repository.test.ts src/legal/documents/canonical-document.test.ts
git commit -m "feat: upsert operator corpus documents"
```

### Task 3: Reusable Corpus Ingestion Service

**Files:**
- Create: `src/legal/documents/normalize-plain-text.ts`
- Create: `src/legal/documents/normalize-plain-text.test.ts`
- Create: `src/services/corpus-ingestion-service.ts`
- Create: `src/services/corpus-ingestion-service.test.ts`

**Interfaces:**
- Consumes: `LoadedCorpusDocument[]`, `LegalDocumentRepository.upsertCorpusDocumentMetadata`, `EmbeddingProvider`, `VectorRepository.replaceChunks`.
- Produces: `CorpusIngestionService.ingest(documents): Promise<CorpusIngestionSummary>`.

- [ ] **Step 1: Write failing deterministic normalization tests**

Pin CRLF normalization, whitespace-only paragraph removal, meaningful numbered paragraphs, stable content hash, and rejection of empty normalized content.

- [ ] **Step 2: Implement `normalizeLegalText` minimally**

Return the same normalized shape used by `normalizeLegalHtml`:

```ts
export function normalizeLegalText(raw: string): {
  content: string;
  contentHash: string;
};
```

Reuse the project SHA-256 helper/pattern rather than introducing a hash dependency.

- [ ] **Step 3: Write failing ingestion service tests**

Assert HTML uses `normalizeLegalHtml`, text uses `normalizeLegalText`, chunking is deterministic, embedding batches respect `embeddingBatchSize`, metadata is upserted before vector persistence, malformed vector output prevents `replaceChunks`, and one failed item does not prevent later valid items while preserving a safe summary.

```ts
expect(vectors.replaceChunks).toHaveBeenCalledWith(expect.objectContaining({
  documentId: canonical.id,
  chunks: expect.arrayContaining([
    expect.objectContaining({ embeddingModel: embeddings.model }),
  ]),
}));
```

- [ ] **Step 4: Run service tests and verify RED**

Run: `npm run test:run -- src/legal/documents/normalize-plain-text.test.ts src/services/corpus-ingestion-service.test.ts`

- [ ] **Step 5: Implement ingestion without long transactions**

Construct the service with `{ legalDocuments, embeddings, vectors, chunkConfig, embeddingBatchSize }`. Process entries sequentially for predictable laptop memory usage. Use the existing chunker and let `VectorRepository` revalidate vector dimensions. Return `{ total, ingested, failed, failures: [{ providerDocumentId, category }] }`; never include raw content in errors.

- [ ] **Step 6: Run focused and existing ingestion tests**

Run: `npm run test:run -- src/legal/documents/normalize-plain-text.test.ts src/services/corpus-ingestion-service.test.ts src/legal/documents/chunk-document.test.ts src/repositories/prisma/vector-repository.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/legal/documents/normalize-plain-text.ts src/legal/documents/normalize-plain-text.test.ts src/services/corpus-ingestion-service.ts src/services/corpus-ingestion-service.test.ts
git commit -m "feat: ingest preloaded legal corpus"
```

### Task 4: Operator CLI

**Files:**
- Create: `scripts/ingest-corpus.ts`
- Create: `scripts/ingest-corpus.test.ts`
- Modify: `package.json`
- Modify: `.env.example`

**Interfaces:**
- Consumes: `loadCorpusManifest`, `CorpusIngestionService`, Prisma repositories, `TransformersJsEmbeddingProvider`.
- Produces: `npm run corpus:ingest -- --manifest <path>`.

- [ ] **Step 1: Write failing argument and orchestration tests**

Extract `parseCorpusCliArgs(args)` and `runCorpusIngestion(dependencies, manifestPath)` so tests do not load BGE or touch PostgreSQL. Test missing flag, unknown flag, safe summary output, and non-zero exit code when any item fails.

- [ ] **Step 2: Run CLI tests and verify RED**

Run: `npm run test:run -- scripts/ingest-corpus.test.ts`

- [ ] **Step 3: Implement the thin executable adapter**

Use `DIRECT_URL` for the operator batch connection by setting the existing Prisma construction path explicitly, or introduce a focused `CORPUS_DATABASE_URL` fallback to `DIRECT_URL` if the current database module cannot accept an override cleanly. Never read Supabase browser keys or a service-role key. Ensure Prisma disconnects in `finally`.

Add:

```json
"corpus:ingest": "tsx scripts/ingest-corpus.ts"
```

If `tsx` is not already present, add it as a development dependency with `npm install --save-dev tsx` during this task and commit the lockfile.

- [ ] **Step 4: Run tests and CLI help/error smoke**

Run: `npm run test:run -- scripts/ingest-corpus.test.ts`

Run: `npm run corpus:ingest -- --manifest /definitely/missing/manifest.json`

Expected: tests PASS; smoke exits safely with a manifest-not-found error and no stack trace/secrets.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .env.example scripts/ingest-corpus.ts scripts/ingest-corpus.test.ts
git commit -m "feat: add local corpus ingestion command"
```

### Task 5: Global Public-Corpus Retrieval and Case Linking

**Files:**
- Modify: `src/repositories/contracts.ts`
- Modify: `src/repositories/prisma/vector-repository.ts`
- Modify: `src/repositories/prisma/vector-repository.test.ts`
- Modify: `src/repositories/prisma/legal-document-repository.ts`
- Modify: `src/repositories/prisma/legal-document-repository.test.ts`

**Interfaces:**
- Produces: `VectorRepository.retrievePublicCorpus({ queryEmbedding, topK })` and `LegalDocumentRepository.linkCorpusSelection({ claim, evidence })`.
- Consumes: `ResearchClaim`, `RetrievedEvidence[]`.

- [ ] **Step 1: Write failing vector SQL tests**

Assert the new SQL contains all three eligibility predicates and does not join `CaseLegalDocument`:

```ts
expect(sql).toContain(`d."visibility" = 'PUBLIC'`);
expect(sql).toContain(`d."ingestionStatus" = 'INGESTED'`);
expect(sql).toContain(`c."active" = true`);
expect(sql).not.toContain(`INNER JOIN "CaseLegalDocument"`);
```

Also reuse malformed-vector and invalid top-K tests for the new method.

- [ ] **Step 2: Implement parameterized global retrieval**

Keep `vectorLiteral` private and reuse it. Return the exact `RetrievedEvidence` projection used by case retrieval so downstream report provenance is unchanged.

- [ ] **Step 3: Write failing owned-link tests**

Prove the method checks a `RUNNING` job, matching lease token, attempt, case id, and user id before upserting selected links. Assert distinct documents are linked once, retrieval score is the best selected score, old selected links for that job are cleared, and invalid claims write nothing.

- [ ] **Step 4: Implement `linkCorpusSelection` in a transaction**

Use the claim, not client-supplied ownership data. Validate all document ids exist and remain public/ingested. Upsert `(caseId, documentId)` with `researchJobId`, `selected: true`, `retrievalScore`, and null search rank. Return the linked document count.

- [ ] **Step 5: Run focused repository tests**

Run: `npm run test:run -- src/repositories/prisma/vector-repository.test.ts src/repositories/prisma/legal-document-repository.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/repositories/contracts.ts src/repositories/prisma/vector-repository.ts src/repositories/prisma/vector-repository.test.ts src/repositories/prisma/legal-document-repository.ts src/repositories/prisma/legal-document-repository.test.ts
git commit -m "feat: retrieve and link preloaded corpus evidence"
```

### Task 6: Research Source Mode and Orchestration

**Files:**
- Modify: `src/lib/env/server.ts`
- Modify: `src/lib/env/server.test.ts`
- Modify: `src/services/legal-research-service.ts`
- Modify: `src/services/legal-research-service.test.ts`
- Modify: `src/services/container.ts`

**Interfaces:**
- Consumes: `researchSourceMode: "preloaded_corpus" | "live_indian_kanoon"`, new repository methods.
- Produces: one `LegalResearchService.runJob(jobId)` supporting both source modes.

- [ ] **Step 1: Write failing conditional environment tests**

Assert corpus mode parses with no Indian Kanoon token, live mode rejects a missing token, default is `preloaded_corpus`, and invalid modes fail.

- [ ] **Step 2: Implement a discriminated/conditional environment schema**

Keep the public `ServerEnvironment` convenient for the container while making `INDIAN_KANOON_API_TOKEN` optional at the base schema and adding a `superRefine` issue only in live mode.

- [ ] **Step 3: Write failing corpus orchestration tests**

Add fixture coverage proving corpus mode:

- persists the research plan;
- never calls `search` or `fetchDocument`;
- embeds a bounded profile/plan string once;
- calls `retrievePublicCorpus`;
- deterministically caps repeated chunks per document;
- links distinct documents before completion;
- completes with traceable evidence;
- completes with zero evidence on an empty corpus;
- stops before linking/completion when the lease is lost after retrieval.

Retain every existing live-mode test by explicitly configuring its fixture with `live_indian_kanoon`.

- [ ] **Step 4: Refactor only the stage-specific middle of `runJob`**

Keep claim, query generation, renew, complete, fail, and logging common. Extract private methods such as:

```ts
private runLiveProviderPath(claim: ResearchClaim, plan: ResearchPlan): Promise<ResearchPathResult>;
private runPreloadedCorpusPath(claim: ResearchClaim, plan: ResearchPlan): Promise<ResearchPathResult>;
```

Both return `{ candidateDocumentCount, selectedDocumentCount, evidence }`. The corpus path retrieves a pool no larger than 50, sorts by score then stable ids, caps at two chunks per document, and slices to `retrievalTopK`.

- [ ] **Step 5: Construct Indian Kanoon only in live mode**

In `container.ts`, pass no provider or an explicit optional provider in corpus mode. Throw a configuration error if live mode somehow lacks the provider. Do not create a fake provider with an empty token.

- [ ] **Step 6: Run focused tests, typecheck, and complete suite**

Run: `npm run test:run -- src/lib/env/server.test.ts src/services/legal-research-service.test.ts src/services/research-job-service.test.ts`

Run: `npm run typecheck`

Run: `npm run test:run`

Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/env/server.ts src/lib/env/server.test.ts src/services/legal-research-service.ts src/services/legal-research-service.test.ts src/services/container.ts
git commit -m "feat: research from a preloaded legal corpus"
```

### Task 7: Real Database, BGE, Flow Verification, and Documentation

**Files:**
- Modify: `README.md`
- Modify: `.env.example`
- Create: `docs/corpus-manifest.example.json`
- Modify tests only if verification exposes a real defect.

**Interfaces:**
- Consumes: the finished operator command and corpus-mode research path.
- Produces: reproducible deployment and smoke-test instructions.

- [ ] **Step 1: Document exact operator and deployment flow**

Document private file preparation, manifest fields, `DIRECT_URL` batch usage, `npm run corpus:ingest`, `RESEARCH_SOURCE_MODE=preloaded_corpus`, hosted runtime variables, BGE cache/memory needs, corpus inspection SQL, and how to switch back to live mode. Label the example document synthetic.

- [ ] **Step 2: Run static verification**

Run:

```bash
npm run db:generate
npm run db:validate
npm run typecheck
npm run lint
npm run test:run
npm run build
```

Expected: every command exits 0.

- [ ] **Step 3: Run real local BGE integration**

Run: `RUN_EMBEDDING_INTEGRATION=1 npm run test:run -- src/ai/embeddings/embedding-live.integration.test.ts`

Expected: actual model loads and returns normalized 384-dimensional vectors.

- [ ] **Step 4: Run real PostgreSQL/pgvector integration**

Against the disposable/test PostgreSQL database, apply all migrations, ingest a synthetic manifest, and query `retrievePublicCorpus`. Verify `UNKNOWN` and `RESTRICTED` fixture documents do not appear.

- [ ] **Step 5: Exercise the service-layer end-to-end flow**

Create or reuse a real test-database `READY_FOR_RESEARCH` case, start/claim research, run corpus mode, verify `RESEARCH_COMPLETE`, `CaseLegalDocument`, `ResearchResult`, and `ResearchEvidence`, then run report generation with mocked Gemini unless a live credential is deliberately enabled. Confirm citation provenance resolves to provider document id.

- [ ] **Step 6: Production startup smoke**

Run `npm run start` after the build with corpus-mode environment and no Indian Kanoon token. Verify `/login` returns 200 and the process starts without constructing the Indian Kanoon provider.

- [ ] **Step 7: Commit documentation and any verified fixes**

```bash
git add README.md .env.example docs/corpus-manifest.example.json
git commit -m "docs: add preloaded corpus deployment workflow"
```
