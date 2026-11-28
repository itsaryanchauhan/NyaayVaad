# NyaayVaad v2 — Milestone 3

NyaayVaad is an AI-assisted legal intake and research application. Milestones 1 and 2 provide authenticated intake, a persistent `CaseProfile`, Indian Kanoon ingestion, local BGE embeddings, pgvector retrieval, and source-traceable `ResearchEvidence`. Milestone 3 converts that already-persisted evidence into an independently verified, versioned report with inspectable citations and an authenticated PDF.

The product provides legal information and research assistance. It is not a court, legal determination, or substitute for professional representation.

## Requirements and install

For the two prepared synthetic scenarios and hosting notes, see [the demo walkthrough](docs/demo-walkthrough.md).

- Node.js 22.12+ (`.nvmrc` uses 22.23.2)
- Supabase Email/Password Auth and PostgreSQL with `pgvector`
- Groq and Gemini credentials
- Indian Kanoon credentials only when `RESEARCH_SOURCE_MODE=live_indian_kanoon`
- Enough local disk and memory for `Xenova/bge-small-en-v1.5`

```bash
nvm use
npm ci
cp .env.example .env.local
npm run db:generate
npm run db:validate
npm run db:migrate
npm run dev
```

`DATABASE_URL` is the pooled Prisma runtime connection. `DIRECT_URL` is the direct/session migration connection. They are explicit and not interchangeable.

Prisma commands read `.env.local` before `.env`, without overriding variables already supplied by the host. The production build generates the Prisma client automatically.

### Vercel

Use Node.js 22 and Fluid compute. `vercel.json` gives API functions a 300-second duration; research and report jobs continue through Next.js `after()` within that budget. Configure the real environment variables from `.env.example` in Vercel, with `RESEARCH_SOURCE_MODE=preloaded_corpus`.

Set `ONNXRUNTIME_NODE_INSTALL=skip` in the Vercel **build environment** before installing dependencies. The CPU runtime ships with the npm package; this prevents its Linux installer from downloading unnecessary CUDA/TensorRT GPU libraries that can make function bundles too large to group on Hobby. Redeploy without the build cache if dependencies were already installed without this setting.

The deployed BGE query model uses writable temporary storage. PDF font files are explicitly included in the production trace. Corpus ingestion remains an operator command, and database migrations use `DIRECT_URL` on the direct or session connection, not the transaction pool.

## Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase project and browser-safe key. No service-role key is used. |
| `DATABASE_URL` / `DIRECT_URL` | Prisma runtime pool and migration connection respectively. |
| `CHAT_PROVIDER` / `STRUCTURED_PROVIDER` | Milestone 1/2 Groq provider selection. |
| `GROQ_API_KEY`, `GROQ_CHAT_MODEL`, `GROQ_STRUCTURED_MODEL` | Server-only Groq configuration. |
| `CASE_PROFILE_*`, `CONVERSATION_*` | Intake readiness, merge, and memory bounds. |
| `CASE_DOCUMENT_MAX_BYTES`, `CASE_DOCUMENT_MAX_TEXT_CHARS`, `CASE_DOCUMENT_MAX_PER_MESSAGE` | Local PDF/DOCX/TXT extraction limits; defaults 10 MB, 50,000 characters, and 3 files. |
| `RESEARCH_SOURCE_MODE` | `preloaded_corpus` (default prototype deployment) or `live_indian_kanoon`. |
| `INDIAN_KANOON_*`, `RESEARCH_*` | Optional live Indian Kanoon access, research bounds, and durable lease configuration. |
| `EMBEDDING_MODEL` | Fixed to `Xenova/bge-small-en-v1.5` for `vector(384)`. |
| `EMBEDDING_BATCH_SIZE`, `LEGAL_CHUNK_*`, `RETRIEVAL_TOP_K` | Local ingestion and retrieval bounds. |
| `REPORT_PROVIDER` | Must be `gemini`. |
| `GEMINI_API_KEY` | Server-only Gemini credential; no default. |
| `REPORT_MODEL` / `REPORT_VERIFICATION_MODEL` | Independently configured generation and verification models. |
| `REPORT_TIMEOUT_MS` | Per Gemini request timeout; default `60000`. |
| `REPORT_JOB_LEASE_SECONDS` | Durable report claim lease; default `300`. |
| `REPORT_EVIDENCE_MAX_CHARS` / `REPORT_EVIDENCE_MAX_ITEMS` | Whole-chunk evidence context bounds; defaults `30000` / `16`. |
| `REPORT_EVIDENCE_PER_DOCUMENT` | Diversity cap; default `2`. |
| `REPORT_MAX_REPAIR_ATTEMPTS` | Bounded verification repair, `0` or `1`; default `1`. |

See [.env.example](.env.example). Secrets have no defaults.

## Deployable chat behavior

Assistant messages render safe Markdown, including headings, emphasis, lists, links, code, and GitHub-flavored tables. Raw model HTML is not rendered, and links are limited to `http` and `https` destinations. On desktop, the case workspace stays within the viewport while the message history and case-understanding panel scroll independently; mobile keeps normal page scrolling.

Each browser send carries a UUID `clientRequestId`. The server stores the user message before calling the AI provider and enforces one user message per case/request id plus at most one assistant reply per user message. If Groq fails, the persisted user message is returned with a safe retryable error and remains visible after reconciliation or refresh. Transport failures restore the draft while preserving the same request id, so resending cannot silently duplicate the user row.

Assistant-only retries use the owner-scoped endpoint:

```text
POST /api/cases/:caseId/messages/:messageId/retry
```

The retry target must be a user message in the authenticated user's case. Repeated or concurrent retries return the already-created assistant reply when one exists. Groq errors are classified into safe timeout, rate-limit, configuration, unavailable, and generic responses without exposing provider bodies. The intake prompt and provider token budget intentionally favor a concise response of roughly two to four short sentences and at most one focused follow-up question.

Deploy `20260926010000_chat_delivery_recovery` before using this behavior. Existing messages remain compatible because both recovery fields are nullable. `DATABASE_URL` should stay on the runtime/transaction pool; migrations must use `DIRECT_URL` on a direct or Supavisor session-mode connection (commonly port 5432), not the transaction-pooler port 6543.

## Chat-led case workflow and private attachments

The conversation is the workflow controller. A complete-looking first message remains `INTAKE`: the assistant presents the structured issue, jurisdiction, facts, and desired outcome for review. The user may correct those details in ordinary chat, type a clear confirmation, or use the in-chat confirmation control. Only confirmation of the currently displayed profile hash moves the case to `READY_FOR_RESEARCH`; stale confirmations are rejected. Later profile changes do not regress active/completed research or report states, but provenance hashes allow old reports to be identified as stale.

Research and report start/retry/progress/result controls live in the message stream. The right side is a read-only, keyboard-accessible inspector with **Case details**, **Legal research**, and **Final report** tabs. Desktop scrolling is contained to message history and inspector content; the composer and tab header remain fixed. Mobile uses natural document flow.

Users may attach up to three `.pdf`, `.docx`, or `.txt` files to a message. Text extraction is performed on the application server with local open-source libraries; no paid document API is called. Only normalized extracted text plus safe metadata and a content hash are persisted. The uploaded binary is not retained, and case documents are not embedded into the shared legal corpus. Image-only/scanned PDFs are rejected with an OCR-required message; OCR, images, legacy `.doc`, and password-protected files remain unsupported. Every upload, message link, and read is owner-scoped through the authenticated case. The two new tables also have owner-following RLS policies as defence in depth.

## Preloaded legal corpus for deployment

The recommended prototype mode is:

```text
RESEARCH_SOURCE_MODE=preloaded_corpus
```

In this mode, research jobs still use the durable PostgreSQL claim/lease state machine, but they search documents already stored in the shared canonical corpus. The deployment does not call Indian Kanoon and does not require `INDIAN_KANOON_API_TOKEN`.

Document embeddings are prepared once on an operator laptop. The deployed server still loads the same BGE model to embed each case query, so the hosting service needs sufficient memory and writable model-cache space for `Xenova/bge-small-en-v1.5`.

### Prepare private source files

Create a gitignored directory:

```text
corpus-private/
  manifest.json
  documents/
    1234567.html
```

Save the public judgment HTML or plain text locally. Copy [the synthetic manifest example](docs/corpus-manifest.example.json) to `corpus-private/manifest.json`, then replace every synthetic field with trusted source metadata. `contentFile` is resolved relative to the manifest and cannot escape its directory.

The operator must explicitly choose `PUBLIC`, `RESTRICTED`, or `UNKNOWN`. Only `PUBLIC` documents enter normal retrieval. Do not label a document public unless its source/access status supports that classification. Missing proceeding status remains `UNKNOWN`.

### Ingest from the laptop

The command uses `DIRECT_URL`, intended for a direct or Supavisor session-mode batch connection. It never uses browser Supabase credentials or a service-role key.

```bash
nvm use
npm ci
DIRECT_URL='postgresql://...' \
  npm run corpus:ingest -- --manifest corpus-private/manifest.json
```

The command validates the whole manifest, normalizes each document, applies deterministic legal chunking, generates local BGE embeddings in batches, and stores `vector(384)` chunks. Re-importing the same provider document id updates that canonical document instead of duplicating it. A changed content hash creates a new active chunk version and deactivates the previous version.

The command prints only aggregate counts and safe provider ids/error categories. It does not print judgment bodies, database credentials, or model prompts.

### Inspect the hosted corpus

Run these through an authenticated database administration connection, not from the browser:

```sql
SELECT "visibility", "ingestionStatus", count(*)
FROM "LegalDocument"
GROUP BY "visibility", "ingestionStatus";

SELECT d."providerDocumentId", d."title", count(c."id") AS active_chunks
FROM "LegalDocument" d
JOIN "LegalDocumentChunk" c ON c."documentId" = d."id" AND c."active" = true
WHERE d."visibility" = 'PUBLIC' AND d."ingestionStatus" = 'INGESTED'
GROUP BY d."id"
ORDER BY d."title";
```

When a ready case begins research, NyaayVaad embeds the structured case/query text, retrieves only active chunks belonging to `PUBLIC` and `INGESTED` documents, creates owner-scoped `CaseLegalDocument` links, and persists normal `ResearchResult` and `ResearchEvidence` rows. Report generation therefore consumes the same traceable evidence contract as live research.

### Optional live Indian Kanoon mode

To restore on-demand search/fetch behavior:

```text
RESEARCH_SOURCE_MODE=live_indian_kanoon
INDIAN_KANOON_API_TOKEN=...
INDIAN_KANOON_API_BASE_URL=https://api.indiankanoon.org
```

The live mode keeps bounded concurrency, timeouts, retries, canonical deduplication, and the same durable job lifecycle. A missing token in live mode fails environment validation at startup.

## Architecture

```mermaid
flowchart TD
  CP[CaseProfile] --> PREP[EvidencePreparationService]
  RR[(ResearchResult + ResearchEvidence)] --> PREP
  PREP --> SNAP[(ReportAttemptEvidence snapshot)]
  SNAP --> GEN[ReportProvider]
  GEN --> GEMINI[Gemini structured generation]
  GEMINI --> VERIFY[ClaimVerificationService]
  VERIFY --> REF[Reference and source validation]
  VERIFY --> QUOTE[Exact quote validation]
  VERIFY --> SEM[Independent semantic verification]
  SEM --> REPORT[(Versioned verified LegalReport)]
  REPORT --> UI[Structured React report]
  REPORT --> PDF[Deterministic PDFKit renderer]
```

Strict boundaries remain:

- `ReportProvider` receives only structured profile/research metadata and selected evidence. It knows nothing about Prisma, pgvector, BGE, Indian Kanoon, or PDF.
- `ClaimVerificationProvider` receives one claim and its allowed source excerpts in a separate request.
- Report generation never searches or reruns retrieval.
- Gemini returns evidence keys, never authoritative source URLs or database identities.
- The UI renders structured text through React; no model HTML is rendered.
- The PDF renderer reads only persisted verified report data and never calls Gemini.

Detailed design and execution plan are in [the Milestone 3 design](docs/superpowers/specs/2026-09-26-milestone-3-report-generation-design.md) and [implementation plan](docs/superpowers/plans/2026-09-26-milestone-3-report-generation.md).

## Lifecycle, durability, and recovery

```text
INTAKE → READY_FOR_RESEARCH → RESEARCHING → RESEARCH_COMPLETE
                                              ↓
                                      GENERATING_REPORT
                                      ├─→ REPORT_COMPLETE
                                      └─→ REPORT_FAILED → retry → GENERATING_REPORT
```

`ReportJob` in PostgreSQL is authoritative. Creating `PENDING` leaves the case at `RESEARCH_COMPLETE`; only atomic claim changes it to `GENERATING_REPORT`. The lease token guards every stage and completion/failure write. Duplicate `runJob()` calls perform no provider work after losing the claim.

Next.js `after()` only triggers `LegalReportService.runJob(jobId)`. Pending and expired-running jobs are recoverable through the API/UI after a missed callback or process restart. Retry and explicit regeneration reset to `PENDING` and follow the same atomic claim path. No Redis, BullMQ, worker, or scanner is hidden in this milestone.

## Evidence preparation

The report context comes only from the completed owned `ResearchResult`. Selection is deterministic: rank/score order, a distinct-document first pass, a per-document cap, total item cap, and total character cap. Chunks are never cut mid-text. Broken provenance or an empty fitting selection fails safely.

`ReportAttemptEvidence` records the exact `E1...En` allow-list and a SHA-256 snapshot hash before generation. A report may cite only this set. The attempt also stores the canonical CaseProfile hash, research result, provider/model, timestamps, and safe usage/error metadata.

## Gemini structured generation

`GeminiReportProvider` uses the fixed official Gemini API origin, server-only key header, timeout/retry handling, JSON-schema response mode, and strict Zod validation. The prompt treats all case/evidence content as untrusted data, forbids new research and invented law, separates user facts from authority, and requires explicit claim ids plus evidence ids.

Gemini receives a deliberately small, hand-authored structural JSON schema because its serving API rejects schemas with excessive constraint state. The returned object is still passed through the complete internal Zod schema, including identifier formats, bounds, cross-reference rules, required sections, and claim/block consistency. The provider-facing schema is therefore a generation aid, not the application trust boundary.

Raw Gemini responses and full prompts are not persisted. Validated normalized sections, blocks, claims, verification results, and citations are persisted instead.

## Claim and citation verification

Every claim passes a separate verification pipeline:

1. Evidence/profile references must exist in the exact attempt context.
2. Evidence must still trace through `ResearchEvidence → LegalDocumentChunk → LegalDocument` for the owned case/result.
3. Any quote must be an exact substring of its cited persisted chunk.
4. A separate verifier request decides `SUPPORTED`, `PARTIALLY_SUPPORTED`, or `UNSUPPORTED`.
5. Verifier-returned evidence ids must be a subset of the claim's allowed ids.

Unsupported, partial, or invalid claims receive at most one constrained repair and a complete independent re-verification. Any remaining unsupported claim fails the attempt. Only `SUPPORTED` claims are committed. Citation labels and source URLs are resolved from persisted documents by the application, not generated by Gemini.

## Versioning and staleness

Successful generation creates `LegalReport` version 1. Explicit regeneration reuses the same research result and creates version N+1. The previous version becomes non-current only inside the successful completion transaction. Failed regeneration leaves the prior current report and all research evidence intact.

Reports store their CaseProfile hash and exact research/evidence snapshot. Reads compare the report hash with the current profile and show a stale notice without automatically rerunning research or generation.

## PDF generation

PDFs are generated on demand from the persisted verified report through `PdfKitReportRenderer`. PDFKit embeds Noto Sans Latin and Devanagari fonts, paginates sections, renders application-owned citation numbers/source metadata, and includes the concise legal-information disclaimer. The endpoint is authenticated and owner-scoped and sends `private, no-store`; no public bucket, filesystem URL, or PostgreSQL PDF blob is introduced.

PDF failure does not change a completed structured report.

## Authorization and RLS

Application ownership checks are primary. Report start/read/retry/recover/regenerate/PDF operations begin with an authenticated user and an owned case. There is no generic report-corpus or legal-document endpoint. A provider evidence id is untrusted until resolved against the owned attempt snapshot.

New report tables have owner-following RLS policies. Shared `LegalDocument` and `LegalDocumentChunk` remain direct-client default-deny. Prisma roles may use `BYPASSRLS`, so repositories still enforce ownership server-side. RLS is defence in depth, not a claim about the Prisma connection path.

## API and UI

```text
GET  /api/cases/:caseId/report
POST /api/cases/:caseId/report
POST /api/cases/:caseId/report/retry
POST /api/cases/:caseId/report/recover
POST /api/cases/:caseId/report/regenerate
GET  /api/cases/:caseId/report/:reportId/pdf
POST /api/cases/:caseId/confirmation
GET  /api/cases/:caseId/documents
POST /api/cases/:caseId/documents
```

The workspace shows ready, queued, generation/verification, failed, complete, and stale states. `/cases/:caseId/report` renders the selected immutable version. Citation markers open source metadata and the exact supporting excerpt, with links taken only from trusted persisted provider metadata.

## Verification

```bash
npm run db:validate
npm run db:generate
npm run typecheck
npm run lint
npm run test:run
npm run build
npm run start
```

Normal tests mock external paid APIs. Database/pgvector/RLS tests are opt-in:

```bash
RUN_DATABASE_INTEGRATION=1 \
DATABASE_URL='postgresql://postgres:password@127.0.0.1:55432/nyaayvaad_test' \
npm run test:run -- \
  src/repositories/prisma/research-database.integration.test.ts \
  src/repositories/prisma/report-database.integration.test.ts
  src/repositories/prisma/case-document-database.integration.test.ts
```

Actual local BGE loading remains:

```bash
RUN_EMBEDDING_INTEGRATION=1 npm run test:run -- \
  src/ai/embeddings/embedding-live.integration.test.ts
```

The PDF tests generate real bytes and extract their text with `pdf-parse`.

## Live report smoke test

1. Configure real Supabase, PostgreSQL, Groq, and Gemini variables; deploy migrations.
2. In `preloaded_corpus` mode, ingest public judgments locally as described above. In live mode, configure a working Indian Kanoon token instead.
3. Complete intake and research until the case is `RESEARCH_COMPLETE` with persisted evidence.
4. Select **Generate report** and observe `PENDING → RUNNING → REPORT_COMPLETE`.
5. Open the report, inspect citation disclosures, and download the PDF.
6. Regenerate explicitly and confirm both versions remain readable.
7. To verify recovery, interrupt after `202`, then use **Resume report** for pending or an expired lease.

A real Gemini or Indian Kanoon integration is considered verified only when genuine credentials were present and an actual request succeeded. Preloaded-corpus verification is reported separately from live Indian Kanoon verification.

## Deferred

- Redis, BullMQ, dedicated/distributed workers, and scheduled scanners
- automatic research refresh, hybrid retrieval, reranking, and autonomous research
- OCR, arbitrary document ingestion into the research corpus, and multiple research providers
- streaming report generation and editable/collaborative reports
- public report-sharing links, email delivery, billing, subscriptions, admin/analytics dashboards, and lawyer marketplace
