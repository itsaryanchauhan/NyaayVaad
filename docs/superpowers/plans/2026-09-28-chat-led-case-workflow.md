# Chat-Led Case Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the case conversation the complete workflow surface for intake review, explicit confirmation, free text-document attachment, legal research, and citation-verified report generation while fixing Gemini report-schema compatibility and viewport/scroll instability.

**Architecture:** Persist confirmation against a deterministic CaseProfile hash, persist extracted user-document text through owner-scoped repositories, and project existing profile/research/report state into in-chat workflow cards. The right column becomes a read-only tabbed inspector. Gemini receives a deliberately simpler response schema, while the existing strict Zod schema and independent verification remain authoritative.

**Tech Stack:** Next.js 16.3 App Router, React 19, TypeScript 5.9, Prisma 7/PostgreSQL/Supabase, Supabase Auth/RLS, Zod 4, Groq, Gemini REST API, `pdf-parse`, `mammoth`, Vitest, Testing Library, Tailwind/global CSS.

**Spec:** `docs/superpowers/specs/2026-09-28-chat-led-case-workflow-design.md`

## Global Constraints

- Preserve all existing Milestone 1-3 ownership, durable-job, evidence-provenance, citation-verification, report-versioning, and PDF guarantees.
- Legal research becomes available only when profile completeness meets `CASE_PROFILE_READY_THRESHOLD` and the user has confirmed the exact current profile hash.
- All workflow actions that start, retry, recover, or regenerate work appear in chat; sidebar tabs are read-only inspectors.
- Support only text-based PDF, DOCX, and UTF-8 TXT; scanned/image-only files must state that OCR is unsupported.
- Default limits: 10 MB per file, 50,000 extracted characters per file, and three attachments per user message.
- Do not store original upload binaries; persist safe metadata and extracted text only.
- User documents never enter pgvector or the shared legal corpus.
- Do not fetch arbitrary user URLs or render raw provider/document HTML.
- Keep `structuredLegalReportSchema` authoritative even though Gemini receives a simpler provider-facing schema.
- Use the existing PostgreSQL job rows and leases as durable truth; browser polling/recovery is only a trigger.
- Read the relevant Next.js 16 guide in `node_modules/next/dist/docs/` before changing route handlers or client/server boundaries.
- Preserve the user's unrelated `next-env.d.ts`, `AGENTS.md`, and `CLAUDE.md` working-tree files.

## Review Focus

- A profile can change between displaying the review card and confirmation; the stale hash must return a conflict and never make research available. Covered in Task 2 service and route tests.
- A duplicate upload or repeated send can race; same-case text hashes and `(caseId, clientRequestId)` must remain idempotent without linking another case's document. Covered in Tasks 4 and 5.
- An attachment can technically parse but contain no meaningful text; PDF/DOCX/TXT extraction must reject whitespace/near-empty results as OCR/invalid input rather than sending empty context. Covered in Task 3.
- Background polling can update the workflow while the user reads older messages; scroll tests must prove that job updates do not move the message container unless it was already near the bottom. Covered in Task 8.
- Gemini may accept the simplified schema but return an object that violates application invariants; provider tests must prove strict Zod validation still rejects it before verification or persistence. Covered in Task 9.

---

## File Structure

### New domain and service files

- `src/domain/intake-review.ts`: profile hash, ready-for-review predicate, decision schema, confirmation request schemas.
- `src/domain/intake-review.test.ts`: deterministic hash/readiness/decision tests.
- `src/services/case-confirmation-service.ts`: owner-scoped confirmation transition and stale-hash handling.
- `src/services/case-confirmation-service.test.ts`: confirmation lifecycle tests.
- `src/services/intake-review-service.ts`: provider-neutral typed confirmation classifier.
- `src/services/intake-review-service.test.ts`: confirm/correct/unclear validation tests.
- `src/ai/prompts/intake-review.ts`: dedicated classifier prompt.
- `src/documents/interfaces/document-text-extractor.ts`: extraction boundary.
- `src/documents/extractors/pdf-text-extractor.ts`: PDF extraction adapter.
- `src/documents/extractors/docx-text-extractor.ts`: DOCX extraction adapter.
- `src/documents/extractors/plain-text-extractor.ts`: strict UTF-8 adapter.
- `src/documents/document-extraction-service.ts`: type/size/text normalization and hash orchestration.
- `src/documents/document-extraction-service.test.ts`: extraction/limit/OCR tests.
- `src/repositories/prisma/case-document-repository.ts`: owned document persistence/linkage.
- `src/repositories/prisma/case-document-repository.test.ts`: ownership/idempotency tests.
- `src/services/case-document-service.ts`: upload orchestration and safe metadata.
- `src/services/case-document-service.test.ts`: service ownership and failure tests.
- `src/app/api/cases/[caseId]/documents/route.ts`: authenticated multipart upload.
- `src/app/api/cases/[caseId]/documents/route.test.ts`: route auth/validation tests.
- `src/app/api/cases/[caseId]/confirmation/route.ts`: quick-confirm endpoint.
- `src/app/api/cases/[caseId]/confirmation/route.test.ts`: route ownership/hash tests.
- `src/components/chat/attachment-composer.tsx`: file picker and extraction status chips.
- `src/components/chat/attachment-composer.test.tsx`: attachment UI tests.
- `src/components/chat/intake-review-card.tsx`: structured in-chat review and actions.
- `src/components/chat/research-workflow-card.tsx`: research actions/progress/summary.
- `src/components/chat/report-workflow-card.tsx`: report actions/progress/results.
- `src/components/chat/workflow-cards.test.tsx`: workflow projection and action tests.
- `src/components/cases/case-inspector.tsx`: accessible read-only tab shell.
- `src/components/cases/case-inspector.test.tsx`: tab/accessibility tests.
- `src/ai/providers/gemini-report-schema.ts`: Gemini-compatible response schema.
- `src/ai/providers/gemini-report-schema.test.ts`: compatibility/strict-validation tests.

### Modified core files

- `prisma/schema.prisma` and two timestamped migrations: confirmation fields, `CaseDocument`, message-document join, RLS.
- `src/repositories/contracts.ts`: confirmation/document/message attachment contracts.
- `src/repositories/prisma/case-repository.ts`: confirmation transition, profile invalidation, attachment-aware messages.
- `src/domain/case-profile.ts`, `src/domain/research.ts`: readiness semantics.
- `src/services/case-profile-service.ts`, `src/services/chat-service.ts`, `src/services/container.ts`: user-first extraction, review decisions, document context.
- `src/domain/messages.ts`: bounded `attachmentIds` and confirmation payload validation.
- `src/ai/prompts/intake.ts`, `src/ai/prompts/case-profile.ts`: review/document behavior and untrusted context separation.
- `src/components/chat/case-workspace.tsx`, `message-list.tsx`, `message-composer.tsx`: pending indicator, attachments, workflow projection, tabs.
- `src/components/research/research-panel.tsx`, `src/components/reports/report-panel.tsx`: read-only inspector content.
- `src/app/cases/[caseId]/page.tsx`: serialized document/confirmation/workflow state.
- `src/app/globals.css`: viewport layout, tab shell, cards, pending animation, mobile behavior.
- `src/ai/providers/gemini-report-providers.ts`, `gemini-client.ts`: compatible schema and safe failure mapping.
- `.env.example`, `src/lib/env/server.ts`, `src/lib/env/server.test.ts`: upload/text limits only.
- `README.md`: workflow, upload limitations, live test procedure.

---

### Task 1: CaseProfile Confirmation Domain and Migration

**Files:**
- Create: `src/domain/intake-review.ts`
- Create: `src/domain/intake-review.test.ts`
- Modify: `src/domain/case-profile.ts`
- Modify: `src/domain/research.ts`
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260928010000_case_profile_confirmation/migration.sql`
- Modify: `src/repositories/contracts.ts`
- Modify: `src/repositories/prisma/report-repository.ts`
- Test: `src/domain/research.test.ts`
- Create: `src/repositories/prisma/case-confirmation-migration-contract.test.ts`

**Interfaces:**
- Consumes: current `CaseProfileState`, `calculateCompleteness`, and protected research/report statuses.
- Produces: `hashIntakeProfile(profile): string`, `isReadyForReview(profile, threshold): boolean`, `isProfileConfirmed(profile): boolean`, and confirmation fields on `CaseProfileRecord`.

- [ ] **Step 1: Write failing domain tests**

```ts
it("distinguishes extraction readiness from user confirmation", () => {
  const profile = { ...completeProfile, confirmedAt: null, confirmedHash: null };
  expect(isReadyForReview(profile, 0.8)).toBe(true);
  expect(isProfileConfirmed(profile)).toBe(false);
  const hash = hashIntakeProfile(profile);
  expect(isProfileConfirmed({ ...profile, confirmedAt: now, confirmedHash: hash })).toBe(true);
});

it("keeps a complete but unconfirmed profile in intake", () => {
  expect(profileMaintainedStatus("INTAKE", true, false)).toBe("INTAKE");
  expect(profileMaintainedStatus("INTAKE", true, true)).toBe("READY_FOR_RESEARCH");
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/domain/intake-review.test.ts src/domain/research.test.ts`

Expected: FAIL because the confirmation helpers and third readiness argument do not exist.

- [ ] **Step 3: Implement deterministic confirmation primitives**

```ts
export type ConfirmableProfile = Pick<CaseProfileState,
  "issue" | "jurisdiction" | "facts" | "desiredOutcome"
>;

export function hashIntakeProfile(profile: ConfirmableProfile) {
  return createHash("sha256").update(JSON.stringify({
    issue: profile.issue,
    jurisdiction: profile.jurisdiction,
    facts: profile.facts,
    desiredOutcome: profile.desiredOutcome,
  })).digest("hex");
}

export function isProfileConfirmed(profile: CaseProfileRecord) {
  return Boolean(profile.confirmedAt) &&
    profile.confirmedHash === hashIntakeProfile(profile);
}
```

Change `profileMaintainedStatus(current, complete, confirmed)` so only `complete && confirmed` may produce `READY_FOR_RESEARCH`; all existing research/report statuses remain preserved.

- [ ] **Step 4: Add confirmation columns and migration contract assertions**

Add nullable `confirmedAt DateTime? @db.Timestamptz(6)` and `confirmedHash String?` to `CaseProfile`. The SQL migration adds both columns without changing existing case statuses. Extend `CaseProfileRecord` with the two fields.

Update report profile hashing to call `hashIntakeProfile`, preventing two divergent hash algorithms.

- [ ] **Step 5: Run domain, migration-contract, type, and Prisma validation**

Run:

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/domain/intake-review.test.ts src/domain/research.test.ts src/repositories/prisma/case-confirmation-migration-contract.test.ts
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:validate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:generate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run typecheck
```

Expected: all commands pass.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260928010000_case_profile_confirmation src/domain/intake-review.ts src/domain/intake-review.test.ts src/domain/case-profile.ts src/domain/research.ts src/domain/research.test.ts src/domain/report.ts src/repositories/contracts.ts src/repositories/prisma/report-repository.ts src/repositories/prisma/case-confirmation-migration-contract.test.ts src/generated/prisma
git -c commit.gpgsign=false commit -m "feat: distinguish intake review from confirmation"
```

### Task 2: Atomic Confirmation Service and Owner-Scoped API

**Files:**
- Create: `src/services/case-confirmation-service.ts`
- Create: `src/services/case-confirmation-service.test.ts`
- Create: `src/app/api/cases/[caseId]/confirmation/route.ts`
- Create: `src/app/api/cases/[caseId]/confirmation/route.test.ts`
- Modify: `src/domain/intake-review.ts`
- Modify: `src/repositories/contracts.ts`
- Modify: `src/repositories/prisma/case-repository.ts`
- Modify: `src/services/container.ts`

**Interfaces:**
- Consumes: `hashIntakeProfile`, `CASE_PROFILE_READY_THRESHOLD`, authenticated user/case ids.
- Produces: `CaseConfirmationService.confirm(userId, caseId, { profileHash, clientRequestId })` returning authoritative message, profile, and status.

- [ ] **Step 1: Write failing service tests for valid, stale, duplicate, incomplete, and cross-user confirmation**

```ts
it("confirms only the currently displayed complete profile", async () => {
  const result = await service.confirm(userId, caseId, {
    profileHash: hashIntakeProfile(completeProfile),
    clientRequestId,
  });
  expect(result.status).toBe("READY_FOR_RESEARCH");
  expect(result.profile.confirmedHash).toBe(hashIntakeProfile(completeProfile));
});

it("rejects a stale profile review", async () => {
  await expect(service.confirm(userId, caseId, {
    profileHash: "a".repeat(64), clientRequestId,
  })).rejects.toMatchObject({ code: "PROFILE_REVIEW_STALE", status: 409 });
});
```

The fake repository must also prove a different user receives `NOT_FOUND`, an incomplete profile receives `CASE_NOT_READY`, and duplicate `clientRequestId` returns the existing confirmation without a second message.

- [ ] **Step 2: Run service tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/services/case-confirmation-service.test.ts`

Expected: FAIL because the service/repository operation does not exist.

- [ ] **Step 3: Add one atomic repository operation**

Add to `CaseRepository`:

```ts
confirmProfileOwned(input: {
  userId: string;
  caseId: string;
  expectedHash: string;
  threshold: number;
  clientRequestId: string;
  confirmedAt: Date;
}): Promise<{
  outcome: "CONFIRMED" | "EXISTING" | "NOT_FOUND" | "NOT_READY" | "STALE";
  profile?: CaseProfileRecord;
  message?: MessageRecord;
}>;
```

Inside one short Prisma transaction: load the owned `INTAKE` case/profile, compute the current hash in application code before the conditional update, verify threshold/hash, insert or reuse the idempotent user confirmation message, update `confirmedAt`/`confirmedHash`, and transition only `INTAKE -> READY_FOR_RESEARCH`.

- [ ] **Step 4: Implement the service and safe errors**

Map outcomes to `NOT_FOUND` 404, `CASE_NOT_READY` 409, and `PROFILE_REVIEW_STALE` 409. Return the authoritative profile/status/message for client reconciliation.

- [ ] **Step 5: Write and run route tests**

Request schema:

```ts
export const confirmCaseProfileSchema = z.object({
  profileHash: z.string().regex(/^[a-f0-9]{64}$/),
  clientRequestId: z.uuid(),
}).strict();
```

Tests must prove unauthenticated requests are 401, malformed hashes are 400, user id is taken only from `requireUser`, and success is 200. Run:

`PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/services/case-confirmation-service.test.ts 'src/app/api/cases/[caseId]/confirmation/route.test.ts'`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/intake-review.ts src/repositories/contracts.ts src/repositories/prisma/case-repository.ts src/services/case-confirmation-service.ts src/services/case-confirmation-service.test.ts src/services/container.ts 'src/app/api/cases/[caseId]/confirmation/route.ts' 'src/app/api/cases/[caseId]/confirmation/route.test.ts'
git -c commit.gpgsign=false commit -m "feat: confirm reviewed case profiles atomically"
```

### Task 3: Local Document Extraction Boundary

**Files:**
- Create: `src/documents/interfaces/document-text-extractor.ts`
- Create: `src/documents/extractors/pdf-text-extractor.ts`
- Create: `src/documents/extractors/docx-text-extractor.ts`
- Create: `src/documents/extractors/plain-text-extractor.ts`
- Create: `src/documents/document-extraction-service.ts`
- Create: `src/documents/document-extraction-service.test.ts`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `.env.example`
- Modify: `src/lib/env/server.ts`
- Modify: `src/lib/env/server.test.ts`

**Interfaces:**
- Consumes: file bytes, original filename, declared media type, configured byte/text limits.
- Produces: `ExtractedCaseDocument { originalName, mediaType, byteSize, textHash, extractedText }` without persistence or provider calls.

- [ ] **Step 1: Write failing extraction orchestration tests**

```ts
it("normalizes extracted text and hashes the normalized value", async () => {
  const output = await service.extract({
    originalName: "lease.pdf",
    mediaType: "application/pdf",
    bytes: new Uint8Array([1, 2, 3]),
  });
  expect(output.extractedText).toBe("Rent is fixed for three years.");
  expect(output.textHash).toMatch(/^[a-f0-9]{64}$/);
});

it.each(["", "   ", "\n\f\n"])("rejects text-empty extraction as OCR-required", async (text) => {
  pdfExtractor.extract.mockResolvedValue(text);
  await expect(service.extract(pdfInput)).rejects.toMatchObject({ code: "DOCUMENT_OCR_REQUIRED" });
});
```

Also cover 10 MB overflow, 50,000-character overflow, extension/MIME mismatch, unsupported types, invalid UTF-8, and filename sanitization.

- [ ] **Step 2: Run tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/documents/document-extraction-service.test.ts`

Expected: FAIL because the extraction boundary does not exist.

- [ ] **Step 3: Install runtime extraction dependencies**

Run:

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm install pdf-parse@2.4.5 mammoth
```

Confirm `pdf-parse` is in `dependencies`, not `devDependencies`.

- [ ] **Step 4: Implement adapters and orchestration**

Define:

```ts
export interface DocumentTextExtractor {
  readonly mediaTypes: readonly string[];
  extract(bytes: Uint8Array): Promise<string>;
}
```

The service selects an adapter only after validating the extension/MIME pair, normalizes CRLF/form-feed/whitespace without destroying paragraphs, rejects text shorter than 20 non-whitespace characters, enforces limits, and hashes the normalized text. Adapter exceptions map to safe `DOCUMENT_MALFORMED`, `DOCUMENT_ENCRYPTED`, or `DOCUMENT_OCR_REQUIRED` errors.

- [ ] **Step 5: Add bounded environment configuration**

Add:

```text
CASE_DOCUMENT_MAX_BYTES=10485760
CASE_DOCUMENT_MAX_TEXT_CHARS=50000
CASE_DOCUMENT_MAX_PER_MESSAGE=3
```

Zod bounds must reject non-integers, values below useful minimums, and excessive limits. Run extraction and environment tests.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json .env.example src/lib/env/server.ts src/lib/env/server.test.ts src/documents
git -c commit.gpgsign=false commit -m "feat: extract case document text locally"
```

### Task 4: CaseDocument Persistence, Ownership, and RLS

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260928020000_case_documents/migration.sql`
- Modify: `src/repositories/contracts.ts`
- Create: `src/repositories/prisma/case-document-repository.ts`
- Create: `src/repositories/prisma/case-document-repository.test.ts`
- Create: `src/services/case-document-service.ts`
- Create: `src/services/case-document-service.test.ts`
- Create: `src/repositories/prisma/case-document-migration-contract.test.ts`
- Create: `src/repositories/prisma/case-document-database.integration.test.ts`

**Interfaces:**
- Consumes: `ExtractedCaseDocument` from Task 3 and authenticated case ownership.
- Produces: `CaseDocumentRecord`, `CaseDocumentRepository.saveOwned`, `listOwned`, `linkToUserMessageOwned`, and `loadMessageContextOwned`.

- [ ] **Step 1: Write failing repository/service ownership and idempotency tests**

```ts
it("reuses the same extracted document within one owned case", async () => {
  const first = await repository.saveOwned(userId, caseId, extracted);
  const second = await repository.saveOwned(userId, caseId, extracted);
  expect(second.id).toBe(first.id);
});

it("cannot link another case's document to a message", async () => {
  await expect(repository.linkToUserMessageOwned({
    userId, caseId, messageId, documentIds: [otherCaseDocumentId],
  })).rejects.toMatchObject({ code: "NOT_FOUND" });
});
```

Cover list ownership, maximum three distinct links, assistant-message rejection, and duplicate link idempotency.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/repositories/prisma/case-document-repository.test.ts src/services/case-document-service.test.ts`

Expected: FAIL because models/contracts do not exist.

- [ ] **Step 3: Add normalized models and indexes**

```prisma
model CaseDocument {
  id               String   @id @default(uuid()) @db.Uuid
  caseId           String   @db.Uuid
  originalName     String
  mediaType        String
  byteSize         Int
  textHash         String
  extractedText    String
  createdAt        DateTime @default(now()) @db.Timestamptz(6)
  updatedAt        DateTime @updatedAt @db.Timestamptz(6)
  case             Case     @relation(fields: [caseId], references: [id], onDelete: Cascade)
  messages         MessageCaseDocument[]
  @@unique([caseId, textHash])
  @@index([caseId, createdAt])
}

model MessageCaseDocument {
  messageId  String @db.Uuid
  documentId String @db.Uuid
  position   Int
  message    Message @relation(fields: [messageId], references: [id], onDelete: Cascade)
  document   CaseDocument @relation(fields: [documentId], references: [id], onDelete: Cascade)
  @@id([messageId, documentId])
  @@unique([messageId, position])
  @@index([documentId])
}
```

Add RLS owner policies through `Case.userId = auth.uid()`. Do not expose direct grants to shared legal-corpus tables.

- [ ] **Step 4: Implement repository and service**

`saveOwned` verifies the case before upsert; `linkToUserMessageOwned` verifies user, case, user-role message, and every document in one transaction. `loadMessageContextOwned` returns bounded ordered document text only for the owned message.

- [ ] **Step 5: Add migration/RLS integration assertions**

Extend the opt-in real database suite to prove owner read/link, cross-user denial, duplicate uniqueness, and case-delete cascade. Run schema validation, generation, focused unit tests, and the integration suite when `TEST_DATABASE_URL` is configured.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260928020000_case_documents src/generated/prisma src/repositories/contracts.ts src/repositories/prisma/case-document-repository.ts src/repositories/prisma/case-document-repository.test.ts src/repositories/prisma/case-document-migration-contract.test.ts src/repositories/prisma/case-document-database.integration.test.ts src/services/case-document-service.ts src/services/case-document-service.test.ts
git -c commit.gpgsign=false commit -m "feat: persist owned case document text"
```

### Task 5: Upload API and Attachment-Aware Message Contract

**Files:**
- Create: `src/app/api/cases/[caseId]/documents/route.ts`
- Create: `src/app/api/cases/[caseId]/documents/route.test.ts`
- Modify: `src/domain/messages.ts`
- Modify: `src/repositories/contracts.ts`
- Modify: `src/repositories/prisma/case-repository.ts`
- Modify: `src/repositories/prisma/chat-message-repository.test.ts`
- Modify: `src/app/api/cases/[caseId]/messages/route.test.ts`
- Modify: `src/services/container.ts`

**Interfaces:**
- Consumes: multipart `File`, `CaseDocumentService`, and `attachmentIds: string[]` on `SendMessageInput`.
- Produces: safe document metadata from upload and authoritative message views including attachment metadata.

- [ ] **Step 1: Write failing message schema and repository tests**

```ts
expect(sendMessageSchema.parse({
  content: "Please review the rent clause.",
  clientRequestId,
  attachmentIds: [documentId],
}).attachmentIds).toEqual([documentId]);

expect(() => sendMessageSchema.parse({
  content: "Review these",
  clientRequestId,
  attachmentIds: [id1, id2, id3, id4],
})).toThrow();
```

Repository tests must prove message creation and links are one transaction, duplicate request reconciliation returns the same attachments, and foreign attachment ids write neither message nor links.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/repositories/prisma/chat-message-repository.test.ts 'src/app/api/cases/[caseId]/messages/route.test.ts'`

Expected: FAIL because `attachmentIds` is rejected/ignored.

- [ ] **Step 3: Extend the message contract and repository transaction**

```ts
export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(8_000),
  clientRequestId: z.uuid(),
  attachmentIds: z.array(z.uuid()).max(3).default([]),
}).strict().superRefine(rejectDuplicateAttachmentIds);
```

`saveUserMessageOwned` receives `attachmentIds`, validates all ownership before creation, links them by request order, and returns a message view with safe attachment metadata.

- [ ] **Step 4: Write failing upload route tests**

Tests construct `FormData` with a synthetic TXT/PDF/DOCX fixture and prove: auth required, exact case id parsed, missing/multiple file fields rejected, safe service errors returned, cross-user hidden, and success returns 201 without extracted text.

- [ ] **Step 5: Implement the route and container wiring**

The handler uses `await request.formData()`, requires exactly one `File`, converts `arrayBuffer()` to `Uint8Array`, and calls `caseDocumentService.uploadOwned`. It never accepts user id, case id, media type, or byte size from JSON fields.

- [ ] **Step 6: Run route/message tests and commit**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/repositories/prisma/chat-message-repository.test.ts 'src/app/api/cases/[caseId]/messages/route.test.ts' 'src/app/api/cases/[caseId]/documents/route.test.ts'
git add src/domain/messages.ts src/repositories/contracts.ts src/repositories/prisma/case-repository.ts src/repositories/prisma/chat-message-repository.test.ts src/services/container.ts 'src/app/api/cases/[caseId]/messages/route.test.ts' 'src/app/api/cases/[caseId]/documents/route.ts' 'src/app/api/cases/[caseId]/documents/route.test.ts'
git -c commit.gpgsign=false commit -m "feat: attach extracted documents to chat turns"
```

### Task 6: User-First Profile Extraction and Conversational Confirmation

**Files:**
- Create: `src/ai/prompts/intake-review.ts`
- Create: `src/services/intake-review-service.ts`
- Create: `src/services/intake-review-service.test.ts`
- Modify: `src/ai/prompts/intake.ts`
- Modify: `src/ai/prompts/case-profile.ts`
- Modify: `src/services/case-profile-service.ts`
- Modify: `src/services/case-profile-service.test.ts`
- Modify: `src/services/chat-service.ts`
- Modify: `src/services/chat-service.test.ts`
- Modify: `src/services/container.ts`

**Interfaces:**
- Consumes: user message, owned attachment context, current profile/review state, `StructuredProvider`.
- Produces: profile update before chat generation, typed review decision, concise assistant review/confirmation response.

- [ ] **Step 1: Write failing profile-source tests**

Prove `CaseProfileService.updateFromUserTurn` sends only existing profile, user text, and bounded labeled document text to the extractor. An assistant reply must not become factual evidence. Prove a changed confirmable field clears `confirmedAt` and `confirmedHash` while protected research/report states do not regress.

- [ ] **Step 2: Run profile tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/services/case-profile-service.test.ts`

Expected: FAIL because extraction currently happens after the assistant response and consumes assistant text.

- [ ] **Step 3: Implement `updateFromUserTurn` and confirmation invalidation**

```ts
updateFromUserTurn(userId: string, caseId: string, input: {
  user: string;
  documents: Array<{ name: string; text: string }>;
}): Promise<CaseProfileRecord>;
```

Merge as today, recalculate completeness, compare old/new profile hashes, and clear confirmation only when the hash changes. Keep the case in `INTAKE` until confirmation.

- [ ] **Step 4: Write failing decision-classifier tests**

```ts
expect(await service.classify(profile, "Yes, that is correct")).toEqual({ decision: "CONFIRM" });
expect(await service.classify(profile, "It was two years, not three")).toEqual({ decision: "CORRECT" });
expect(await service.classify(profile, "What do you mean?")).toEqual({ decision: "UNCLEAR" });
```

Also assert prompt injection in the user's answer cannot override the strict schema/system prompt.

- [ ] **Step 5: Implement the strict decision service and prompt**

Use `StructuredProvider.generateStructured` with a strict Zod enum object. The service classifies only when the profile is complete, unconfirmed, and the prior workflow state requested review; otherwise it returns `null` and normal intake continues.

- [ ] **Step 6: Write failing ChatService orchestration tests**

Cover:

- strong first message updates profile, then asks for review but remains `INTAKE`;
- typed confirmation uses `CaseConfirmationService` and returns `READY_FOR_RESEARCH`;
- correction updates the profile and asks for another review;
- relevant lease dispute prompts an optional agreement upload;
- attachments are labeled untrusted and bounded;
- profile extraction failure still allows a reply and returns the existing warning;
- persisted-message retry preserves attachments and does not rerun user-message persistence.

- [ ] **Step 7: Reorder ChatService and update prompts**

Flow:

```text
save/reuse user message and links
  -> load owned attachment context
  -> if awaiting review, classify the response
  -> confirm or update profile from user turn
  -> load conversation memory with authoritative current profile
  -> generate and persist concise assistant response
  -> summarize
  -> return profile/status/workflow state
```

The assistant prompt explicitly requests review, offers document attachment when exact wording matters, and only mentions research after confirmed status.

- [ ] **Step 8: Run service tests and commit**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/services/case-profile-service.test.ts src/services/intake-review-service.test.ts src/services/chat-service.test.ts
git add src/ai/prompts/intake.ts src/ai/prompts/intake-review.ts src/ai/prompts/case-profile.ts src/services/intake-review-service.ts src/services/intake-review-service.test.ts src/services/case-profile-service.ts src/services/case-profile-service.test.ts src/services/chat-service.ts src/services/chat-service.test.ts src/services/container.ts
git -c commit.gpgsign=false commit -m "feat: review and confirm intake through conversation"
```

### Task 7: Attachment Composer and Pending Assistant Feedback

**Files:**
- Create: `src/components/chat/attachment-composer.tsx`
- Create: `src/components/chat/attachment-composer.test.tsx`
- Modify: `src/components/chat/message-composer.tsx`
- Modify: `src/components/chat/message-list.tsx`
- Modify: `src/components/chat/case-workspace.tsx`
- Modify: `src/components/chat/case-workspace.test.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: upload endpoint safe metadata and `pending` chat state.
- Produces: attachment ids for send, visible attachment chips, `assistantPending` message-list status.

- [ ] **Step 1: Write failing attachment component tests**

Prove valid selection posts multipart data, shows `Extracting…` then filename/ready, prevents more than three files, exposes server extraction errors, removes a chip, and does not permit send while any upload is pending.

- [ ] **Step 2: Write failing assistant pending-state tests**

```ts
fireEvent.click(screen.getByRole("button", { name: "Send message" }));
expect(screen.getByRole("status", { name: "Assistant is responding" }))
  .toHaveTextContent("NyaayVaad is reviewing your message");
resolveFetch(successfulReply);
await waitFor(() => expect(screen.queryByLabelText("Assistant is responding")).toBeNull());
```

Also verify it disappears for a retryable error while the persisted user message remains.

- [ ] **Step 3: Run UI tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/components/chat/attachment-composer.test.tsx src/components/chat/case-workspace.test.tsx`

Expected: FAIL because attachment and assistant pending UI do not exist.

- [ ] **Step 4: Implement composer integration**

Add a paperclip button labeled `Attach document`, hidden file input accepting `.pdf,.docx,.txt`, attachment chips, and `attachmentIds` in the message request. Clear ready attachments only after the authoritative message response or persisted-message failure reconciliation.

- [ ] **Step 5: Implement accessible pending message**

`MessageList` receives `assistantPending`. Render an assistant-shaped `role="status" aria-label="Assistant is responding"` item with three-dot animation. Disable animation under `prefers-reduced-motion`.

- [ ] **Step 6: Run UI tests and commit**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/components/chat/attachment-composer.test.tsx src/components/chat/case-workspace.test.tsx
git add src/components/chat/attachment-composer.tsx src/components/chat/attachment-composer.test.tsx src/components/chat/message-composer.tsx src/components/chat/message-list.tsx src/components/chat/case-workspace.tsx src/components/chat/case-workspace.test.tsx src/app/globals.css
git -c commit.gpgsign=false commit -m "feat: show chat attachments and response progress"
```

### Task 8: In-Chat Workflow Cards, Inspector Tabs, and Stable Scrolling

**Files:**
- Create: `src/components/chat/intake-review-card.tsx`
- Create: `src/components/chat/research-workflow-card.tsx`
- Create: `src/components/chat/report-workflow-card.tsx`
- Create: `src/components/chat/workflow-cards.test.tsx`
- Create: `src/components/cases/case-inspector.tsx`
- Create: `src/components/cases/case-inspector.test.tsx`
- Modify: `src/components/chat/message-list.tsx`
- Modify: `src/components/chat/case-workspace.tsx`
- Modify: `src/components/chat/case-workspace.test.tsx`
- Modify: `src/components/cases/case-profile-panel.tsx`
- Modify: `src/components/research/research-panel.tsx`
- Modify: `src/components/reports/report-panel.tsx`
- Modify: `src/app/cases/[caseId]/page.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: serialized `CaseProfile`, `ResearchViewClient`, `ReportViewClient`, and safe document metadata.
- Produces: `CaseWorkflowView`, in-chat actions/progress, `CaseInspector` read-only tabs, and container-only scroll behavior.

- [ ] **Step 1: Write failing pure workflow-state tests**

Test the rendered outcomes for incomplete intake, ready-for-review, confirmed research-ready, pending/running/failed/completed research, zero evidence, report-ready, each report stage, failed report, and completed report. Assert no action button appears inside `CaseInspector`.

- [ ] **Step 2: Write failing action tests**

Prove:

- confirmation posts the displayed hash and switches to research-ready;
- research start/retry/recover uses existing endpoints once despite double clicks;
- completed research card shows actual query/document/evidence counts and strongest titles;
- report start/retry/recover/regenerate uses existing endpoints once;
- `Review research details` activates the research inspector tab;
- report completion exposes read/PDF/source navigation.

- [ ] **Step 3: Write failing scroll tests**

Mock a `.message-list` element with `scrollHeight`, `clientHeight`, and `scrollTop`. Assert:

```ts
expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
expect(messageList.scrollTo).toHaveBeenCalledAfterOwnSend();
expect(messageList.scrollTo).not.toHaveBeenCalledForBackgroundUpdateWhenReadingHistory();
```

CSS assertions require the desktop `.case-page` to fill the app viewport, outer overflow hidden, workspace flex-grow/min-height zero, composer/tab header fixed inside their grids, and only `.message-list`/`.inspector-body` vertically scrollable. Mobile assertions require natural page flow.

- [ ] **Step 4: Run workflow/layout tests and verify RED**

Run:

`PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/components/chat/workflow-cards.test.tsx src/components/cases/case-inspector.test.tsx src/components/chat/case-workspace.test.tsx`

Expected: FAIL because actions remain in sidebar panels and `scrollIntoView` is still used.

- [ ] **Step 5: Implement workflow projection and cards**

Keep state in `CaseWorkspace`; move existing trigger/polling logic into focused cards without changing API contracts. Map raw stages to the exact human labels in the spec. Poll every three seconds while active, show elapsed state, and allow one automatic `recover` call after a 10-second pending grace period or lease expiry. Atomic server claims remain the duplicate-work guard.

- [ ] **Step 6: Implement the read-only inspector**

Use `role="tablist"`, `role="tab"`, `aria-selected`, keyboard Left/Right/Home/End navigation, and one `role="tabpanel"`. Refactor `ResearchPanel` and `ReportPanel` to remove mutating controls and accept view data only.

- [ ] **Step 7: Replace document scrolling with container scrolling**

Use a ref to the message-list container. Determine `wasNearBottom` before state updates using a 96-pixel threshold. After an own send, scroll the container to its `scrollHeight`; after assistant/workflow updates, do so only if the prior position was near bottom. Never call `scrollIntoView`.

- [ ] **Step 8: Run workflow/layout tests and commit**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/components/chat/workflow-cards.test.tsx src/components/cases/case-inspector.test.tsx src/components/chat/case-workspace.test.tsx src/components/research/research-panel.test.tsx src/components/reports/report-panel.test.tsx
git add src/components/chat src/components/cases src/components/research/research-panel.tsx src/components/research/research-panel.test.tsx src/components/reports/report-panel.tsx src/components/reports/report-panel.test.tsx 'src/app/cases/[caseId]/page.tsx' src/app/globals.css
git -c commit.gpgsign=false commit -m "feat: drive case workflow from chat"
```

### Task 9: Gemini-Compatible Report Schema and Safe Failure Detail

**Files:**
- Create: `src/ai/providers/gemini-report-schema.ts`
- Create: `src/ai/providers/gemini-report-schema.test.ts`
- Modify: `src/ai/providers/gemini-report-providers.ts`
- Modify: `src/ai/providers/gemini-report-providers.test.ts`
- Modify: `src/ai/providers/gemini-client.ts`
- Modify: `src/ai/providers/gemini-client.test.ts`
- Modify: `src/domain/errors.ts`
- Modify: `src/components/chat/report-workflow-card.tsx`

**Interfaces:**
- Consumes: existing report input and strict `structuredLegalReportSchema`.
- Produces: `geminiStructuredReportJsonSchema`, precise safe provider categories, and the same `ReportProvider` output contract.

- [ ] **Step 1: Write failing schema compatibility tests**

Assert the provider schema has required objects/enums but recursively contains no `pattern`, `minItems`, `maxItems`, numeric bounds, or Zod refinement artifacts. Assert the provider still passes its returned value through `structuredLegalReportSchema`:

```ts
expect(() => validateGeminiReportResponse(reportWithUnknownClaimReference))
  .toThrowError(expect.objectContaining({ code: "PROVIDER_MALFORMED_RESPONSE" }));
```

- [ ] **Step 2: Write failing HTTP classification tests**

Mock 400 `INVALID_ARGUMENT`, 429, 401, timeout, and 503. Assert safe categories:

```text
400 -> PROVIDER_MALFORMED_REQUEST
401/403 -> PROVIDER_AUTHENTICATION
429 -> PROVIDER_RATE_LIMITED
timeout -> PROVIDER_TIMEOUT
5xx after retry -> PROVIDER_UNAVAILABLE
```

Never assert or persist raw Google response text.

- [ ] **Step 3: Run provider tests and verify RED**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/ai/providers/gemini-report-schema.test.ts src/ai/providers/gemini-client.test.ts src/ai/providers/gemini-report-providers.test.ts`

Expected: FAIL because the provider currently sends the full strict schema and collapses 400/5xx errors.

- [ ] **Step 4: Implement a hand-authored compatible JSON Schema**

Export a frozen object with `type`, `properties`, `required`, `additionalProperties: false`, and the existing small enums. Do not derive it from the strict Zod schema. Keep `parseProviderOutput(structuredLegalReportSchema, output.value)` unchanged as the authority after Gemini returns.

- [ ] **Step 5: Implement safe HTTP error mapping**

Parse only Google's top-level error `status` for categorization; do not store its message. Map the domain error to a concise workflow-card explanation and retain retryability rules.

- [ ] **Step 6: Run provider and report-service regression tests**

Run:

`PATH=/opt/homebrew/opt/node@22/bin:$PATH npx vitest run src/ai/providers/gemini-report-schema.test.ts src/ai/providers/gemini-client.test.ts src/ai/providers/gemini-report-providers.test.ts src/services/legal-report-service.test.ts`

Expected: PASS.

- [ ] **Step 7: Perform a credential-gated schema smoke test**

Use the configured `REPORT_MODEL` and a synthetic prompt. Print only HTTP status, safe error category, and candidate count. Expected: Gemini does not return the previous HTTP 400 schema-complexity error. Do not print the API key, response text, prompt, or generated report.

- [ ] **Step 8: Commit**

```bash
git add src/ai/providers/gemini-report-schema.ts src/ai/providers/gemini-report-schema.test.ts src/ai/providers/gemini-report-providers.ts src/ai/providers/gemini-report-providers.test.ts src/ai/providers/gemini-client.ts src/ai/providers/gemini-client.test.ts src/domain/errors.ts src/components/chat/report-workflow-card.tsx
git -c commit.gpgsign=false commit -m "fix: use Gemini-compatible report schema"
```

### Task 10: Documentation, Database Verification, Live Retry, and Browser Flow

**Files:**
- Modify: `README.md`
- Modify: `.env.example`
- Modify: `docs/superpowers/specs/2026-09-28-chat-led-case-workflow-design.md` only if implementation requires a documented clarification
- Test: complete repository

**Interfaces:**
- Consumes: all previous tasks.
- Produces: reproducible setup, migration, attachment, chat-led workflow, and live verification instructions.

- [ ] **Step 1: Update README with exact user and operator behavior**

Document confirmation semantics, supported upload formats/limits, no binary retention, no OCR, no document embeddings, chat workflow cards, inspector tabs, automatic durable-job recovery triggers, Gemini schema distinction, and deployment environment variables.

- [ ] **Step 2: Run generated-client and static verification**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:validate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run db:generate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run typecheck
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint
```

Expected: all pass with zero warnings.

- [ ] **Step 3: Run the complete automated suite**

Run: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm test`

Expected: all existing 218 tests plus new tests pass; only credential/database-gated tests may remain explicitly skipped.

- [ ] **Step 4: Apply migrations to a disposable pgvector database**

Create a disposable PostgreSQL database with pgvector, run `npm run db:migrate`, and execute opt-in integration/RLS tests under the non-superuser test role. Confirm both migrations apply from the previous production migration state, owner access succeeds, and cross-user document/profile access fails.

- [ ] **Step 5: Apply migrations to the configured Supabase database**

Use the explicit migration/session connection derived from `DIRECT_URL`, run `npm run db:migrate`, and verify only schema/version/aggregate metadata. Do not print credentials, extracted document text, conversations, or report prose.

- [ ] **Step 6: Run production build and startup smoke**

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run build
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run start
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:3000/login
```

Expected: build passes and `/login` returns 200.

- [ ] **Step 7: Exercise the authenticated browser flow**

Create a fresh case and verify:

```text
strong initial prompt -> review requested, status remains INTAKE
attach text PDF/DOCX/TXT -> extraction chip -> message persists after refresh
correct one field -> fresh review card
confirm in chat -> READY_FOR_RESEARCH
search similar cases -> visible stage updates -> research summary card
generate report -> queued/drafting/verifying states -> REPORT_COMPLETE
read report -> inspect citation -> download readable PDF
```

Also scroll upward before an AI/job update and confirm the page and message position do not jump.

- [ ] **Step 8: Retry the currently failed report only after live schema acceptance**

Use the owned retry route or service flow. Verify a new attempt preserves the failed attempt, reuses the existing `ResearchResult`, completes strict validation and independent claim verification, produces a current version, and leaves evidence provenance intact. If Gemini fails for a different reason, record the exact safe category without claiming success.

- [ ] **Step 9: Run final diff/privacy inspection**

```bash
git diff --check
git status --short
git diff -- . ':!next-env.d.ts' ':!AGENTS.md' ':!CLAUDE.md'
rg -n "GEMINI_API_KEY=.+|GROQ_API_KEY=.+|INDIAN_KANOON_API_TOKEN=.+|SUPABASE.*KEY=.+" . --glob '!node_modules/**' --glob '!.env*'
```

Confirm no secret, upload fixture containing personal data, extracted user document, raw model response, or temporary diagnostic script is staged.

- [ ] **Step 10: Commit documentation and verified final state**

```bash
git add README.md .env.example docs/superpowers/specs/2026-09-28-chat-led-case-workflow-design.md
git -c commit.gpgsign=false commit -m "docs: document chat-led case workflow"
```

Do not push unless the user explicitly asks.

---

## Final Verification Report Requirements

Report exact evidence for:

- original test count (`218` passing before this plan) and new count;
- typecheck, lint, Prisma validation/generation, complete tests, build, and startup;
- whether both migrations executed on disposable PostgreSQL and Supabase;
- whether RLS ran under a non-superuser role;
- which PDF/DOCX/TXT extractors were genuinely exercised;
- whether an image-only PDF was rejected as OCR-required;
- whether confirmation/correction survived refresh;
- whether page and message position remained stable during live updates;
- whether Gemini accepted the simplified schema;
- which Gemini model was called;
- whether the failed report retry reached `REPORT_COMPLETE`;
- whether exact claim/citation provenance and PDF download were exercised;
- what was mocked versus genuinely executed.
