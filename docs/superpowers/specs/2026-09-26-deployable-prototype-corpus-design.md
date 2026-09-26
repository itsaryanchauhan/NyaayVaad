# Deployable Prototype and Preloaded Corpus Design

## Objective

Make the current NyaayVaad application usable as a deployed prototype without requiring Indian Kanoon during ordinary case research. An operator prepares a small, trusted corpus on a development laptop, generates BGE embeddings locally, and writes the canonical documents, chunks, and vectors to the same PostgreSQL/Supabase database used by the deployment. A deployed case then produces persisted, source-traceable research evidence by searching that corpus.

This slice also fixes the intake chat issues observed during live testing: GitHub-flavored Markdown and tables render safely, the workspace does not grow with the conversation, replies are concise, and a persisted user message remains visible and retryable when assistant generation fails.

User document uploads, OCR, and document embeddings from chat remain outside this slice. They will be implemented separately after the deployment-critical path works.

## Success Criteria

- An operator can ingest saved Indian Kanoon HTML or text files through a local command without a live Indian Kanoon credential.
- Re-running the command does not duplicate canonical documents or active chunks.
- Embeddings are generated locally with the existing `EmbeddingProvider` and stored in the hosted pgvector database.
- The deployed application can run research using only `PUBLIC`, successfully ingested corpus documents.
- Corpus research creates the same owned case-document relationships, `ResearchResult`, and traceable `ResearchEvidence` expected by report generation.
- Live Indian Kanoon research remains available as an explicitly configured alternative.
- Indian Kanoon credentials are not required when corpus-only mode is selected.
- Assistant Markdown, including GFM tables, renders without enabling raw HTML.
- On desktop, the workspace fits the viewport and only the message list scrolls. Mobile retains a usable document flow.
- Intake replies are short and contain at most one focused follow-up question.
- If Groq fails after the user message is persisted, the UI shows that persisted message and offers an assistant retry without creating a duplicate user message.
- Existing research durability, ownership, visibility, report provenance, and citation guarantees remain intact.

## Scope

### Included

- Operator-only local corpus manifest and ingestion command.
- Canonical document upsert through repository/service boundaries.
- Existing deterministic normalization, chunking, local BGE embeddings, and pgvector storage.
- Configurable `PRELOADED_CORPUS` and `LIVE_INDIAN_KANOON` research modes.
- Corpus-only semantic retrieval and case-specific evidence persistence.
- Safe Markdown/GFM rendering for chat messages.
- Desktop workspace scroll containment.
- Concise intake response policy and provider output bound.
- Persisted-message reconciliation and assistant-only retry.
- Tests and deployment documentation.

### Deferred

- User-facing document upload.
- PDF/DOCX/TXT chat extraction.
- OCR.
- User-document embeddings or RAG.
- Corpus management UI.
- Scheduled ingestion or crawling.
- Redis, BullMQ, or dedicated workers.
- Hybrid retrieval or reranking.
- Arbitrary URL ingestion.

## Architecture

Two research sources share the existing durable job boundary and converge before research completion:

```text
                                  LIVE_INDIAN_KANOON
CaseProfile -> ResearchPlan -> search/fetch/normalize/chunk/embed
       |                                      |
       |                                      v
       |                             canonical shared corpus
       |                                      |
       +---- PRELOADED_CORPUS ----------------+
                                              |
                                              v
                                public-corpus semantic retrieval
                                              |
                                              v
                             owned CaseLegalDocument relationships
                                              |
                                              v
                              ResearchResult + ResearchEvidence
                                              |
                                              v
                                      RESEARCH_COMPLETE
```

`ResearchJob` remains authoritative. `after()` remains a best-effort trigger, and both modes run through the existing atomic claim, lease renewal, failure, retry, and stale-recovery behavior. The selected source mode changes research stages inside `LegalResearchService`; it does not introduce a second job implementation.

The report subsystem remains unchanged. It consumes persisted `ResearchEvidence` and therefore cannot tell whether evidence originated from a live search or the preloaded corpus.

## Configuration

Add one server-only setting:

```text
RESEARCH_SOURCE_MODE=preloaded_corpus | live_indian_kanoon
```

`preloaded_corpus` is the documented prototype deployment mode. Indian Kanoon token, timeout, retry, and search-concurrency settings become conditionally required or used only for `live_indian_kanoon`. The fixed provider base URL remains enforced in live mode.

The existing embedding model and dimensionality stay centralized:

```text
Xenova/bge-small-en-v1.5
vector(384)
```

Document and query embeddings must use the same provider formatting and normalization already enforced by `EmbeddingProvider`.

## Operator Corpus Manifest

The local command accepts a versioned JSON manifest whose entries point only to local files. It never accepts a remote URL to fetch.

Conceptual structure:

```json
{
  "version": 1,
  "documents": [
    {
      "provider": "INDIAN_KANOON",
      "providerDocumentId": "1234567",
      "canonicalUrl": "https://indiankanoon.org/doc/1234567/",
      "title": "Synthetic Example v. Synthetic Respondent",
      "contentFile": "./documents/1234567.html",
      "contentFormat": "html",
      "visibility": "PUBLIC",
      "court": "Supreme Court of India",
      "decisionDate": "2020-01-02",
      "citation": null,
      "caseNumber": null,
      "proceedingStatus": "UNKNOWN"
    }
  ]
}
```

Rules:

- The manifest is strictly Zod validated and versioned.
- `providerDocumentId` plus provider remains the canonical identity.
- `canonicalUrl` must match the approved Indian Kanoon public document origin/path.
- `contentFile` is resolved relative to the manifest and must remain inside the manifest directory. Path traversal is rejected.
- Supported formats are `html` and `text`.
- The operator must explicitly classify visibility. Only `PUBLIC` documents are eligible for normal retrieval. `UNKNOWN` and `RESTRICTED` remain stored but excluded.
- Missing legal metadata stays null or `UNKNOWN`; the command does not invent it.
- Raw input files and manifests are operator data and remain gitignored by default.

## Corpus Ingestion Service

An operator CLI is a thin adapter around a reusable `CorpusIngestionService`.

For each manifest item it:

1. Validates identity, trusted canonical URL, metadata, and local content path.
2. Reads the local file with a configured maximum size.
3. Normalizes HTML using the existing deterministic parser or normalizes plain text through a text-specific deterministic path.
4. Upserts the canonical `LegalDocument` by `(sourceProvider, providerDocumentId)` using the existing metadata precedence rules.
5. Chunks normalized content using the existing structure-aware chunker.
6. Generates document embeddings in bounded batches through `EmbeddingProvider`.
7. Persists document content and chunks through the focused `VectorRepository` transaction.
8. Reports document counts and safe failures without printing judgment bodies or secrets.

No slow model or file work occurs inside a database transaction. `replaceChunks` preserves the existing content-hash/idempotency behavior: the new content version becomes active and previous chunks become inactive. A failed item does not delete a previously valid ingested version.

The CLI connects using an explicit operator database URL. Documentation will recommend the direct/session connection appropriate for a local batch task, never a browser credential or service-role key.

## Canonical Repository Changes

`LegalDocumentRepository` gains focused methods for operator ingestion and case linking rather than exposing Prisma in the service:

- `upsertCorpusDocumentMetadata(...)`
- `linkCorpusSelection(...)`

The metadata upsert reuses the current canonical merge behavior and uniqueness constraint. It does not require a user or case because canonical corpus records are shared and inaccessible through user-facing routes.

The case-link operation is different: it requires the live `ResearchClaim`, verifies its lease/attempt, and creates or updates `CaseLegalDocument` rows only for the claimed owned case. This preserves the authorization chain:

```text
User -> Case -> CaseLegalDocument -> LegalDocument -> LegalDocumentChunk
```

No general legal-document endpoint is added.

## Preloaded Corpus Retrieval

`VectorRepository` remains the only boundary containing pgvector SQL. It gains a typed global-corpus query that:

- searches only active chunks;
- requires `LegalDocument.visibility = PUBLIC`;
- requires `LegalDocument.ingestionStatus = INGESTED`;
- requires a non-null vector with the configured dimensionality;
- returns complete `RetrievedEvidence` traceability metadata;
- uses parameterized Prisma SQL;
- has a validated maximum result limit.

The preloaded research path performs:

1. Claim and renew the durable research lease.
2. Generate and persist the structured `ResearchPlan` as today.
3. Build a bounded retrieval text from the profile, keywords, statutes, and generated queries.
4. Generate one query embedding through `EmbeddingProvider`.
5. Retrieve a bounded pool from the public canonical corpus.
6. Deterministically rank by semantic score, cap repeated chunks per document, and select the configured evidence top K.
7. Create owned `CaseLegalDocument` links for the distinct selected documents.
8. Complete through the existing repository transaction, persisting `ResearchResult` and `ResearchEvidence`.

For this small prototype corpus, one combined query embedding is preferred over embedding every generated query. It reduces deployed latency and memory pressure while keeping generated queries inspectable. Per-query retrieval remains a future extension if corpus size or evaluation demonstrates a need.

If the corpus contains no eligible matches, research completes with zero evidence, consistent with the existing empty-search behavior. The UI explains that the preloaded corpus had no relevant public judgment. Report generation remains unavailable or fails its existing no-evidence precondition rather than fabricating support.

## Live Indian Kanoon Mode

The existing live path remains intact behind the source-mode selection:

```text
search -> canonical search-hit upsert -> candidate selection -> fetch -> normalize
       -> chunk -> embed -> case-scoped retrieval -> evidence persistence
```

The container constructs `IndianKanoonProvider` only in live mode. Corpus mode must start successfully without `INDIAN_KANOON_API_TOKEN`.

## Chat Rendering

Assistant and user messages render through `react-markdown` with `remark-gfm` so bold text, lists, links, and tables display correctly. Raw HTML support is not enabled. Links receive safe external-link attributes, and message content is rendered as React elements rather than injected HTML.

CSS provides readable spacing for paragraphs, lists, code, blockquotes, and horizontally scrollable tables on narrow screens. Model text remains untrusted data.

## Chat Layout

On desktop, the workspace receives a viewport-bounded height. The chat panel and its grid children use `min-height: 0`; only `.message-list` uses vertical overflow. The composer stays visible at the bottom of the chat column while the right sidebar scrolls independently if its research/report content is taller than the viewport.

On smaller screens, the current stacked page flow remains, with a bounded message area rather than forcing the entire page into a desktop-height shell.

## Concise Intake Responses

The intake system prompt adds an explicit response contract:

- usually two to four short sentences;
- acknowledge only the most important point;
- ask at most one focused question;
- avoid broad legal explanations during intake;
- use a short list only when it materially improves comprehension;
- do not emit tables during ordinary intake unless the user asks for one.

`ChatInput` gains an optional provider-neutral output-token limit, and the Groq adapter maps it to the provider request. The business service selects a conservative intake limit from configuration or a small fixed application default; Groq-specific options do not leak into `ChatService`.

## Persisted Message Failure and Retry

The existing root cause is that `ChatService` persists the user message before calling Groq, but the client adds that user message only after the entire request succeeds. When Groq fails, the database and browser diverge.

The revised contract is:

1. The client immediately renders a pending user message with a generated idempotency key.
2. The message endpoint validates and persists the user message once using that key.
3. If assistant generation succeeds, it returns both the authoritative user record and assistant record.
4. If assistant generation fails, it returns a safe error plus the authoritative persisted user record and a retry token/message identifier.
5. The UI replaces the optimistic item with the persisted item and offers **Retry response**.
6. The retry endpoint verifies ownership and generates an assistant reply for that existing user message. It never creates another user message.

This requires a nullable unique client request key on user messages, scoped to the case, plus an assistant linkage to the triggering user message. The precise schema will use fields on `Message` rather than a new job subsystem because assistant generation remains synchronous for this prototype.

Duplicate initial requests with the same key return/reuse the existing user message. Duplicate retry requests must not create multiple replies; the repository enforces at most one assistant response per triggering user message. A failed retry leaves the user message intact.

Provider failures are normalized into safe categories such as rate limit, timeout, authentication/configuration, unavailable, and generic provider failure. The user sees a concise retryable message; response bodies, API keys, and prompt content are not exposed or logged.

## API Changes

Existing message creation remains:

```text
POST /api/cases/:caseId/messages
```

Its request gains a required client-generated idempotency key and its failure response may include the persisted user message.

Add:

```text
POST /api/cases/:caseId/messages/:messageId/retry
```

The retry route authenticates, validates IDs, verifies that `messageId` is an owned user message without an assistant reply, and delegates to `ChatService`. It accepts no user id or arbitrary historical content.

Research API routes do not change. Their behavior is selected by server configuration.

## Database Changes

Add message-delivery fields with narrowly scoped constraints:

- `Message.clientRequestId` nullable for migration compatibility.
- `Message.inReplyToMessageId` nullable self-reference for assistant replies.
- unique `(caseId, clientRequestId)` where the request id is present.
- unique `inReplyToMessageId` where present, ensuring one assistant response per user message.

The migration preserves all existing messages. Existing research/corpus tables require no structural change for corpus-only retrieval because canonical documents, chunks, case links, results, and evidence already exist.

New RLS policy changes are not required for shared corpus data, which remains direct-client default-deny. Message policies must continue to follow case ownership. Prisma application queries retain mandatory owner filters because the runtime role may bypass RLS.

## Security

- Corpus ingestion is a local operator command, not an HTTP endpoint.
- It accepts local files only and rejects path traversal and oversized input.
- Canonical URLs are validated against the trusted Indian Kanoon origin and document path.
- Only explicitly `PUBLIC` documents participate in retrieval.
- Shared corpus tables remain inaccessible through user-facing routes.
- Case-document links and evidence completion require the claimed owned research job.
- Vector SQL remains parameterized and isolated in `PrismaVectorRepository`.
- Markdown raw HTML is disabled.
- Message retry is owner-scoped and cannot target another case or another user's message.
- No API or database secret is added to the client bundle.

## Error Handling

- Manifest/schema/path errors fail before processing the affected item and identify the manifest entry without printing its body.
- A document embedding or database failure records a safe CLI error and preserves any prior valid corpus version.
- Research lease loss stops completion and uses the existing recovery path.
- Empty corpus retrieval completes with zero evidence; malformed embeddings fail rather than being persisted.
- Groq failure preserves the user message and exposes an assistant-only retry action.
- Profile extraction or summary failure after a successful reply remains a non-destructive warning.

## Testing Strategy

### Corpus ingestion

- manifest schema accepts valid HTML/text entries;
- rejects unknown versions, remote content paths, traversal, untrusted URLs, oversized files, and invalid dates/enums;
- canonical identity deduplicates repeat imports;
- metadata improvements merge without weakening restricted visibility;
- repeat identical ingestion does not multiply active chunks;
- changed content replaces active chunks while retaining canonical identity;
- embedding dimensions are validated.

### Corpus retrieval and orchestration

- global query includes only public, ingested, active chunks;
- restricted and unknown documents are excluded;
- parameter bounds and vector dimensionality are enforced;
- selected corpus documents are linked only to the claimed owned case;
- evidence traces to chunk, document, and provider id;
- corpus mode never calls `LegalSearchProvider`;
- live mode preserves existing search/fetch behavior;
- corpus mode works without an Indian Kanoon token;
- duplicate `runJob()` and stale recovery continue to pass;
- completed research remains consumable by report generation.

### Chat

- bold, lists, safe links, and GFM tables render;
- raw HTML is displayed/ignored safely rather than executed;
- workspace classes preserve an inner scroll region;
- concise prompt/output contract is passed to the provider;
- optimistic user message reconciles with the stored record;
- provider failure returns the persisted message;
- retry uses the existing message and creates one assistant response;
- duplicate create/retry requests are idempotent;
- cross-user retry is denied.

### Verification

- Preserve the complete existing test suite.
- Run typecheck, lint, Prisma validation/generation, Vitest, and production build.
- Execute the migration against the configured disposable/test PostgreSQL database.
- Execute real pgvector corpus retrieval against PostgreSQL where available.
- Run the actual local BGE model and record observed dimensionality where available.
- Ingest a synthetic public corpus fixture, exercise `READY_FOR_RESEARCH -> RESEARCH_COMPLETE`, generate the persisted report, and confirm citation traceability.
- Start the production server and smoke-test authenticated routes where credentials permit.

## Deployment and Operating Procedure

1. Apply migrations to the hosted Supabase database.
2. On the laptop, create a private corpus directory containing saved judgment HTML/text and the manifest.
3. Run the corpus ingestion command against the hosted database using the operator database connection.
4. Confirm corpus counts and run a semantic retrieval smoke test locally.
5. Deploy the Next.js application with `RESEARCH_SOURCE_MODE=preloaded_corpus`, runtime database/Supabase values, Groq values, Gemini values, and the existing BGE/research/report configuration.
6. Do not configure Indian Kanoon credentials on the deployment unless live mode will be used.
7. Complete a real intake, begin research, inspect selected authorities/evidence, generate a report, inspect citations, and download the PDF.

The deployed service still loads the BGE model to embed each case query. Document embeddings are not regenerated in deployment. The hosting plan therefore needs enough memory and writable cache space for the small BGE model; deployment documentation will state and smoke-test this requirement rather than implying that preloading removes query-embedding runtime needs.

## Files Expected to Change

- `.env.example`
- `README.md`
- `package.json` and lockfile for safe Markdown/GFM dependencies and the ingestion script
- `prisma/schema.prisma` and a focused message-idempotency migration
- `src/lib/env/server.ts`
- `src/services/container.ts`
- `src/services/legal-research-service.ts`
- a new corpus ingestion service and CLI adapter
- research and legal-document repository contracts/implementations
- `src/repositories/prisma/vector-repository.ts`
- chat provider contract/Groq adapter, prompt, service, route, and UI components
- focused CSS and tests

No report-generation provider, citation verifier, PDF renderer, or public corpus endpoint should require redesign.
