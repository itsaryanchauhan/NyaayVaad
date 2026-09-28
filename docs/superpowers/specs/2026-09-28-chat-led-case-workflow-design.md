# Chat-Led Case Workflow Design

**Date:** 2026-09-28  
**Status:** Approved in conversation; written specification pending user review  
**Scope:** Intake confirmation, user-document text extraction, chat-led research and report actions, live workflow feedback, workspace navigation, and the Gemini report-schema compatibility fix.

## 1. Outcome

The case conversation becomes the primary controller for the complete prototype workflow:

```text
Conversational intake
  -> targeted clarification
  -> optional document attachment and extraction
  -> structured case review
  -> explicit user confirmation
  -> in-chat research action and progress
  -> in-chat research summary
  -> in-chat report action and progress
  -> verified report links
```

The right side of the workspace becomes a read-only inspector with three tabs:

- Case details
- Legal research
- Final report

All actions that advance, retry, or recover the workflow appear in the conversation. The tabs expose detail without forcing users to discover the next step elsewhere.

This work extends the current Milestone 1-3 architecture. It does not replace the existing chat, research, report, ownership, job, evidence, or PDF subsystems.

## 2. Existing Problems and Root Causes

### Premature intake completion

Profile completeness currently depends only on the presence and confidence of four fields. The first strong message can exceed the readiness threshold, so the assistant immediately declares the intake complete. There is no persisted distinction between "the extractor has enough information" and "the user confirmed this understanding."

### Silent assistant wait

The client renders the optimistic user message but does not render an assistant placeholder. The user sees no conversational indication that Groq is working.

### Page movement and scroll instability

`MessageList` calls `scrollIntoView` on an end marker. That API may scroll every eligible ancestor, including the document, so an arriving response can move the complete page. The desktop page height is also approximated using a fixed subtraction despite a variable title bar and page padding.

### Fragmented workflow controls

Research and report controls live in separate vertically stacked sidebar panels. Completion is shown as metrics but is not translated into a concise conversational handoff. Users must infer what to do next.

### Missing user-document workflow

User-facing upload was explicitly deferred in the previous prototype slice. There is currently no attachment model, upload endpoint, extraction service, message linkage, or composer control.

### Gemini report failure

The configured `gemini-2.5-flash` request reaches Gemini, but Google returns HTTP 400 `INVALID_ARGUMENT`: the generated JSON Schema creates too many serving states. The provider-facing schema inherits complex regexes, nested array limits, and refinements from the strict application schema. The application correctly records a safe `PROVIDER_FAILURE`, but it discards the useful safe provider category.

## 3. Architectural Principle

The conversation is the workflow surface; persisted domain state remains authoritative.

```text
Persisted messages + profile confirmation + attachments
                     +
ResearchJob / ResearchResult
                     +
ReportJob / LegalReport
                     |
                     v
             Chat workflow projection
```

Workflow cards are deterministic UI projections of persisted state. They are not fabricated assistant messages and do not duplicate durable job state. Refreshing the page reconstructs the same cards from the server-loaded case data.

The sidebar tabs consume the same state as read-only inspectors. They never decide whether an action is authorized or a citation is valid.

## 4. Intake State and Explicit Confirmation

### Readiness is two-stage

The existing `completenessScore` remains the measure of whether the four structured fields contain enough information. Crossing the configured threshold changes the intake experience to **ready for review**, but does not make legal research available.

Research readiness requires both:

1. `completenessScore >= CASE_PROFILE_READY_THRESHOLD`
2. a user confirmation tied to the current structured profile hash

Add lightweight confirmation provenance to `CaseProfile`:

```text
confirmedAt       DateTime?
confirmedHash     String?
```

The hash uses the existing deterministic CaseProfile hashing approach over issue, jurisdiction, facts, and desired outcome. A matching hash proves exactly which structured understanding the user confirmed.

### Case lifecycle

No new public case status is required. While the profile is complete but unconfirmed, the case remains `INTAKE`; the UI derives `READY_FOR_REVIEW`. A successful confirmation moves it to `READY_FOR_RESEARCH`.

```text
INTAKE incomplete
  -> INTAKE ready for review
  -> explicit confirmation
  -> READY_FOR_RESEARCH
```

Before research begins, a subsequent profile change clears the confirmation fields and returns the case to `INTAKE`. Existing research/report lifecycle protections remain unchanged: later chat/profile maintenance cannot regress `RESEARCHING`, `RESEARCH_COMPLETE`, report states, or completed historical results.

### Conversational confirmation

When the profile first reaches the threshold, the assistant should not say that intake is complete. It should provide a concise review and ask whether it is accurate. The chat renders a structured review card from the server-owned profile so the model is not the authority for field values.

The user may:

- type a normal confirmation such as "yes, that is correct";
- type a correction in natural language;
- select `Confirm details`;
- select `Make a correction`, which focuses the composer with a short prompt.

Add a small provider-neutral structured decision contract:

```ts
type IntakeReviewDecision = {
  decision: "CONFIRM" | "CORRECT" | "UNCLEAR";
};
```

The decision classifier receives only the pending review state and the new user message. It does not replace CaseProfile extraction. `CONFIRM` is accepted only if the profile hash still matches the review presented to the user. `CORRECT` follows the normal profile extraction/merge path and generates a fresh review. `UNCLEAR` produces one concise clarification question.

The quick-confirm action posts a normal, server-authored confirmation intent through an owner-scoped endpoint rather than allowing the client to set status directly. The service persists a user-visible message such as "I confirm these case details are accurate" so the conversation history explains the state transition.

### Confirmation API

Add a thin authenticated route consistent with current route conventions:

```text
POST /api/cases/:caseId/confirmation
```

The request includes the profile hash shown by the client. The service verifies ownership, threshold, current hash, current lifecycle, and idempotency. It never accepts a user id or a requested case status.

Typed confirmation through the ordinary message route invokes the same confirmation service after structured decision classification. Both paths share one state transition implementation.

## 5. Intake Conversation Policy

The intake prompt changes from "stop when all four fields exist" to:

- ask one focused question at a time;
- verify material chronology, party roles, relevant amounts, and the desired outcome;
- avoid repetitive questions when information is already clear;
- suggest a relevant document when exact wording may affect understanding;
- when sufficiently complete, summarize the structured understanding and request confirmation;
- never represent extracted confidence as user confirmation;
- after confirmation, explain that the user may search the available public judgment corpus.

The assistant remains concise. It should not turn confirmation into an exhaustive questionnaire or provide a legal lecture during intake.

## 6. User Document Attachments

### Supported formats

The prototype supports:

- text-based PDF
- DOCX
- UTF-8 plain text

Scanned or image-only documents are rejected with a clear statement that OCR is not supported yet. Image uploads, legacy DOC files, arbitrary URLs, password-protected documents, and other formats are not accepted.

Extraction uses local server libraries and incurs no model/API charge:

- PDF through the existing `pdf-parse` dependency, moved to runtime dependencies
- DOCX through a focused extraction library such as `mammoth`
- TXT through strict UTF-8 decoding

### Data model

Add an owned `CaseDocument` model:

```text
id
caseId
originalName
mediaType
byteSize
textHash
extractedText
extractionStatus
errorCategory
createdAt
updatedAt
```

Add a join between `Message` and `CaseDocument` so the exact documents supplied with a user turn remain inspectable. A document belongs to exactly one case and can be attached only to user messages in that case.

The initial implementation stores extracted text and metadata, not the original binary. This keeps deployment simple and avoids public storage or database binary blobs. The UI explains that text was extracted and the original file is not retained by the prototype.

### Limits and validation

- maximum file size: a small configurable limit, default 10 MB;
- maximum extracted text: bounded, default 50,000 characters per file;
- maximum attachments per message: three;
- filename is display metadata only and is sanitized;
- MIME type and extension must agree;
- extraction occurs outside database transactions;
- malformed, encrypted, unsupported, or text-empty documents fail without attaching partial content;
- a normalized SHA-256 text hash supports duplicate detection within the case.

### Upload and message flow

```text
select file
  -> authenticated upload route
  -> validate ownership/type/size
  -> extract and validate text
  -> persist CaseDocument
  -> return safe attachment metadata/id
  -> composer displays pending attachment chip
  -> send message with attachment ids
  -> server verifies every id belongs to the owned case
  -> persist message-document links
  -> provide bounded extracted text to chat/profile services
```

The upload route accepts files, not URLs:

```text
POST /api/cases/:caseId/documents
```

No general document-download or arbitrary case-document endpoint is added. The case workspace may load safe attachment metadata only through the owned case response or a narrowly scoped owned route.

### AI context

Attachment text is labeled as untrusted document data and separated from system instructions. The complete extracted text is not sent indefinitely. The message turn may include a bounded excerpt suitable for intake; durable conversation history retains the filename and the user's message. The CaseProfile stores only relevant extracted facts, not the entire agreement.

Document text is not embedded, added to pgvector, or included in the shared legal corpus.

## 7. Chat Workflow Projection

`CaseWorkspace` receives one consolidated initial workflow view and maintains it through existing API polling. The message stream renders normal messages followed by the workflow projection appropriate to the current state.

### Review card

Shown when completeness is above threshold and confirmation does not match the current profile hash. It displays the four structured fields and in-chat confirmation/correction actions.

### Research action and progress card

Shown after confirmation. It owns:

- `Search similar cases`
- queued and running progress
- resume/retry actions
- the completed human-readable summary
- `Review research details`, which selects the Legal research inspector tab

Progress labels map existing durable stages into understandable text:

```text
PENDING             -> Waiting to start
QUERY_GENERATION    -> Preparing focused search queries
SEARCH              -> Searching public judgments
DOCUMENT_FETCH      -> Loading selected judgments
NORMALIZATION       -> Preparing judgment text
EMBEDDING           -> Indexing legal passages
RETRIEVAL           -> Ranking relevant passages
COMPLETED           -> Research complete
```

For preloaded-corpus mode, unused intermediate stages are simply skipped.

The completion card states actual persisted counts and briefly lists the strongest selected authorities. It does not claim relevance beyond the retrieval result and does not expose embeddings or internal scores.

### Report action and progress card

Shown after research completes with evidence. It owns:

- `Generate citation-verified report`
- queued, recovery, retry, and regeneration actions
- live progress
- completion links for reading, PDF download, and source inspection

Stage labels:

```text
PENDING                -> Waiting to start
EVIDENCE_PREPARATION   -> Preparing retrieved evidence
GENERATION             -> Drafting the report
VERIFICATION           -> Verifying claims and citations
REPAIR                 -> Correcting unsupported claims
COMPLETED               -> Report complete
```

The client polls while a job is pending or running. After a short grace period it may call the existing recovery endpoint once for stranded `PENDING` work. When a running lease becomes stale, it may similarly offer or initiate one safe recovery. These endpoints retain atomic claim and lease protections; the browser is a trigger, never the durable executor.

Safe failure messages distinguish configuration/authentication, rate limiting, timeout, malformed provider response, unsupported-claim verification, and generic availability without exposing provider response bodies or prompts.

## 8. Read-Only Inspector Tabs

The right column contains an accessible tablist:

1. **Case details**: structured fields, confidence, confirmation state, and attachment metadata.
2. **Legal research**: generated queries, corpus counts, selected judgments, and source links already authorized through the owned research result.
3. **Final report**: current version, verification state, prior versions, staleness, and navigation to the full report.

Tabs may display small status indicators. They contain no actions that start, retry, or advance jobs. In-chat actions may select a tab for inspection.

On small screens, the tabs remain above their active content and the conversation retains priority.

## 9. Loading and Scroll Behavior

### Assistant pending state

Immediately after optimistic user-message insertion, the message list adds an assistant-shaped status item:

```text
NyaayVaad is reviewing your message...
```

It uses an accessible live status and subtle animation that respects `prefers-reduced-motion`. It disappears when the reply or retry error arrives.

Attachment extraction has its own chip status: extracting, ready, or failed. Sending is disabled until selected attachments finish extraction.

### Scroll containment

On desktop:

- the application frame uses the available viewport below the header;
- the case page is a flex column with `min-height: 0` and hidden outer overflow;
- the variable-height title bar occupies natural space;
- the workspace fills the remaining space rather than using a guessed subtraction;
- the chat history is the only scrollable area in the left panel;
- the active inspector body is the only scrollable area in the right panel;
- the composer and tab headers remain visible.

`scrollIntoView` is removed. The message container manages its own `scrollTop`. It scrolls to the bottom after the user's own send and after an assistant reply only when the user was already near the bottom. Reading older messages is not interrupted by background job updates.

On mobile, natural document scrolling remains. The chat history has a bounded usable height, and actions remain inside the conversation.

## 10. Gemini Provider-Facing Schema

Keep `structuredLegalReportSchema` as the authoritative application validator. Add a separate Gemini-compatible response schema containing only the structural constraints Gemini needs:

- object/array/string/boolean types;
- required properties;
- small enums;
- nullable quote object;
- no regex patterns;
- no nested large `maxItems` state expansion;
- no application-level `superRefine` rules.

```text
Gemini-compatible schema
  -> provider JSON response
  -> strict structuredLegalReportSchema.parse
  -> reference and claim verification
  -> persisted verified report
```

Relaxing the provider hint does not relax application safety. Malformed ids, duplicate sections, invalid claim relationships, URLs, HTML, unsupported citations, and every existing strict rule remain rejected after the response returns.

`GeminiClient` will map safe HTTP categories more precisely. For Google 400 schema/request errors it records `PROVIDER_MALFORMED_REQUEST` or an equivalent safe internal category rather than collapsing everything into generic failure. Raw response bodies, prompts, and credentials remain unlogged and unpersisted.

Automated tests mock Gemini. A credential-gated smoke test sends the compatible schema to the configured model and verifies that Google accepts the request before a failed report is retried.

## 11. Service and Repository Boundaries

Add focused components consistent with the current architecture:

```text
DocumentExtractionService
  -> PdfTextExtractor / DocxTextExtractor / PlainTextExtractor

CaseDocumentRepository
  -> owner-scoped metadata/text persistence and message linkage

CaseConfirmationService
  -> readiness/hash validation and atomic confirmation transition

IntakeDecisionService
  -> provider-neutral structured confirmation classification

CaseWorkflowProjection
  -> pure mapping of persisted state into UI workflow state
```

`ChatService` coordinates the current message's verified attachment context and confirmation decision but does not parse files or directly use Prisma. Research and report services remain unchanged except for safe provider-error improvements.

Route handlers continue to authenticate, validate, owner-scope, call services, and return safe responses.

## 12. Security and Privacy

- Every confirmation and document operation begins from an authenticated owned case.
- Attachment ids from clients are revalidated against the same case before message linkage or AI use.
- File types, sizes, extracted length, and names are validated server-side.
- No arbitrary URL fetch is introduced.
- Extracted document content is untrusted prompt data and never a system instruction.
- Document text is not logged by default.
- User documents do not enter the shared legal corpus or another case's retrieval.
- The original upload is not made public and is not retained in this prototype.
- Shared canonical judgments remain inaccessible through direct corpus browsing.
- Research, report, PDF, citation, and regeneration ownership rules remain intact.
- The UI renders model and extracted text as safe React content, never unsanitized HTML.

Add RLS for `CaseDocument` and the message-document join through owned cases, while retaining mandatory Prisma ownership checks because the runtime role may bypass RLS.

## 13. Failure Handling

- Extraction failure preserves the conversation and gives the attachment a removable failed state.
- Empty PDF/DOCX extraction reports that OCR may be required; it does not send an empty attachment to AI.
- Chat provider failure preserves the user message and its linked documents and retains assistant-only retry.
- Confirmation hash mismatch returns a conflict and refreshes the review instead of confirming stale fields.
- Research/report trigger failure leaves durable job state recoverable.
- Research with zero evidence explains the result and does not offer report generation.
- Report provider rejection records the precise safe category and preserves research and prior successful report versions.
- UI polling failures show a non-destructive reconnect state and can retry without duplicating jobs.

## 14. Testing Strategy

### Confirmation

- a complete initial message remains `INTAKE` and produces ready-for-review;
- incomplete profiles continue targeted intake;
- typed confirmation and quick confirmation use the same transition;
- corrections update the profile and require reconfirmation;
- stale profile hashes cannot be confirmed;
- duplicate confirmation is idempotent;
- cross-user confirmation is hidden as not found;
- profile maintenance cannot regress research/report states.

### Attachments

- accepts valid text PDF, DOCX, and TXT;
- extracts text locally and persists safe metadata/text/hash;
- rejects oversize, mismatched, encrypted, malformed, unsupported, and image-only files;
- enforces extracted-text and per-message attachment limits;
- detects same-case duplicate extracted text;
- attachments survive refresh and remain linked to the originating message;
- cross-case/cross-user attachment ids are rejected;
- prompt-injection text in an attachment remains data;
- chat/profile services receive only bounded owned attachment context.

### Chat UI and layout

- pending assistant indicator appears immediately and disappears on completion/error;
- attachment extraction states prevent premature send;
- review, research, and report workflow cards appear only in valid states;
- all workflow actions exist in chat, not inspector tabs;
- tab selection and chat-to-tab navigation work;
- `scrollIntoView` is absent;
- near-bottom behavior scrolls only the message container;
- reading older messages is not disrupted;
- desktop outer page overflow is contained and mobile flow remains usable.

### Research/report handoff

- confirmed intake exposes the research action;
- live durable job stages map to user-facing labels;
- duplicate clicks do not create duplicate jobs;
- stranded pending and stale running recovery remain safe;
- research completion uses actual persisted counts/documents;
- zero evidence does not expose report generation;
- report completion exposes read/PDF/source actions.

### Gemini report fix

- provider-facing schema omits state-exploding regex/array constraints;
- strict application schema still rejects every malformed report condition;
- Google HTTP categories map to safe domain categories;
- current model accepts the simplified schema in an optional live smoke test;
- failed report retry completes against persisted research evidence when credentials permit;
- claim verification, provenance, versioning, PDF, and ownership regression tests remain green.

### Database

- migrations apply to disposable PostgreSQL;
- attachment ownership and cascade behavior are correct;
- RLS permits the owner and denies another authenticated user;
- confirmation transition is atomic;
- existing research/report evidence remains unchanged.

## 15. Delivery Sequence

1. Confirmation domain/schema/repository/service/API with TDD.
2. Local document extraction and owned attachment persistence with TDD.
3. Chat prompt/service integration for review, typed confirmation, and document context.
4. Chat pending indicator and container-only scrolling.
5. Workflow projection and in-chat research/report controls.
6. Read-only inspector tabs.
7. Gemini provider-schema compatibility and safe error classification.
8. Database/RLS verification, full regression suite, build, startup, live Gemini smoke, and browser flow.

The existing failed report is retried only after the compatible Gemini schema passes its live smoke test.

## 16. Explicitly Deferred

- OCR and image extraction
- storing original user-upload binaries
- user-document embeddings or RAG
- arbitrary URL ingestion
- uploads into the shared legal corpus
- editable CaseProfile fields outside conversational correction
- Redis, BullMQ, dedicated workers, or scheduled scanners
- streaming model responses
- collaborative cases or shared reports
- billing, analytics, admin tooling, or public report links

## 17. Completion Criteria

This slice is complete only when:

- a strong first message leads to review, not immediate research readiness;
- a user can confirm or correct the structured understanding entirely through chat;
- research becomes available only after explicit confirmation;
- text PDF/DOCX/TXT attachments extract without paid services and survive refresh;
- the assistant offers document attachment when wording is materially useful;
- pending assistant work is visible;
- the desktop page no longer jumps or scrolls as messages arrive;
- research and report actions/progress/results are controlled from chat;
- the right tabs are read-only inspectors;
- Gemini accepts the provider-facing report schema;
- strict application validation and independent citation verification remain intact;
- the previously failing report can be safely retried;
- typecheck, lint, all tests, migrations/RLS, production build, startup, PDF, and the complete browser flow are actually verified.
