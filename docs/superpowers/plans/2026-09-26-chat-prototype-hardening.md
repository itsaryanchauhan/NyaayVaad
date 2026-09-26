# Chat Prototype Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make intake chat readable, viewport-stable, concise, and recoverable when the user message persists but Groq fails.

**Architecture:** Render model text as sanitized React Markdown with GFM support, constrain the desktop workspace so message history owns scrolling, and add provider-neutral response limits. Add case-scoped message idempotency and assistant reply linkage so initial sends and assistant-only retries reconcile the browser with persisted state without duplicating messages.

**Tech Stack:** React 19, Next.js 16 App Router, TypeScript, Prisma/PostgreSQL, Zod, react-markdown, remark-gfm, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-09-26-deployable-prototype-corpus-design.md`

## Global Constraints

- Preserve server-side ownership checks and existing case/profile/conversation-memory behavior.
- Never render raw model HTML or use `dangerouslySetInnerHTML`.
- The intake response should normally be two to four short sentences with at most one focused question.
- A failed assistant call must not delete or hide the persisted user message.
- Retrying an assistant response must not insert a second user message or a second assistant reply.
- Provider errors must not expose response bodies, prompts, credentials, or stack traces.
- Do not add streaming, a durable chat job system, user document upload, OCR, or RAG in this slice.

## Review Focus

- Markdown links with unsafe schemes must not become clickable script/data URLs; Task 1 pins safe link behavior.
- Concurrent duplicate send/retry requests must resolve to one user and one assistant row; Tasks 4 and 5 pin database-enforced idempotency.
- An existing pre-migration message without request/reply ids must continue loading and summarizing normally; Task 3 pins backward compatibility.
- Mobile layout must not inherit a desktop fixed viewport that hides the composer; Task 2 pins the responsive override.
- A provider timeout/rate limit after persistence must return the stored user record and a retryable safe category; Tasks 4 and 6 pin the contract.

---

### Task 1: Safe GitHub-Flavored Markdown Rendering

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/components/chat/message-content.tsx`
- Create: `src/components/chat/message-content.test.tsx`
- Modify: `src/components/chat/message-list.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Produces: `MessageContent({ content }: { content: string })`.
- Consumes: untrusted persisted message text.

- [ ] **Step 1: Install narrowly scoped Markdown dependencies**

Run: `npm install react-markdown remark-gfm`

- [ ] **Step 2: Write failing rendering/security tests**

Test `**bold**`, unordered/ordered lists, fenced code, a GFM table, normal HTTPS links with `target="_blank" rel="noreferrer"`, and unsafe `javascript:`/raw `<script>` input that never produces executable HTML.

```tsx
render(<MessageContent content={'| A | B |\n|---|---|\n| 1 | 2 |'} />);
expect(screen.getByRole("table")).toBeInTheDocument();
```

- [ ] **Step 3: Run focused test and verify RED**

Run: `npm run test:run -- src/components/chat/message-content.test.tsx`

- [ ] **Step 4: Implement React Markdown without raw HTML**

Use `ReactMarkdown` plus `remarkGfm`. Do not install/use `rehype-raw`. Supply controlled components for links and a table wrapper:

```tsx
<ReactMarkdown
  remarkPlugins={[remarkGfm]}
  components={{
    a: ({ href, children }) => safeHttpUrl(href)
      ? <a href={href} target="_blank" rel="noreferrer">{children}</a>
      : <span>{children}</span>,
    table: ({ children }) => <div className="message-table-scroll"><table>{children}</table></div>,
  }}
>{content}</ReactMarkdown>
```

Replace `<p>{message.content}</p>` with `<MessageContent content={message.content} />`. Add scoped typography/table/code styles.

- [ ] **Step 5: Run focused tests and lint**

Run: `npm run test:run -- src/components/chat/message-content.test.tsx`

Run: `npm run lint`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/components/chat/message-content.tsx src/components/chat/message-content.test.tsx src/components/chat/message-list.tsx src/app/globals.css
git commit -m "fix: render chat markdown and tables safely"
```

### Task 2: Viewport-Bounded Chat Layout

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/components/chat/case-workspace.test.tsx`

**Interfaces:**
- Consumes: existing `.workspace-grid`, `.chat-panel`, `.message-list`, `.workspace-sidebar` markup.
- Produces: desktop inner scrolling with a mobile stacked override.

- [ ] **Step 1: Add a failing class/layout contract test**

Assert the workspace renders separate message-list and sidebar scroll containers and the composer remains outside the message list. Add a small stylesheet contract test only if the repository has no CSS testing mechanism; otherwise use a source assertion focused on required declarations.

- [ ] **Step 2: Implement desktop containment**

Set a viewport-derived `height`/`max-height` on `.workspace-grid`, `min-height: 0` on grid/flex children, `overflow: hidden` on `.chat-panel`, `overflow-y: auto` on `.message-list`, and independent sidebar overflow. Remove the desktop message-list `max-height` that allows grid growth.

- [ ] **Step 3: Preserve mobile flow**

Inside the existing breakpoint, reset workspace height/max-height and overflow, retain column layout, and give `.message-list` a bounded mobile height so the composer remains reachable.

- [ ] **Step 4: Run UI tests and build**

Run: `npm run test:run -- src/components/chat/case-workspace.test.tsx src/components/chat/message-content.test.tsx`

Run: `npm run build`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css src/components/chat/case-workspace.test.tsx
git commit -m "fix: contain case chat scrolling"
```

### Task 3: Message Idempotency and Reply-Link Migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260926010000_chat_delivery_recovery/migration.sql`
- Modify: `src/repositories/contracts.ts`
- Create: `src/repositories/prisma/chat-message-repository.test.ts`
- Modify: `src/repositories/prisma/case-repository.ts`
- Modify: `src/repositories/prisma/research-migration-contract.test.ts` or create a focused migration contract test.

**Interfaces:**
- Produces repository methods `saveUserMessageOwned`, `saveAssistantReplyOwned`, `findAssistantReplyOwned`, and `findRetryableUserMessageOwned`.
- Preserves `listMessagesOwned`, summary queries, and compatibility of historical rows.

- [ ] **Step 1: Write the failing migration contract test**

Assert the SQL adds nullable `clientRequestId` and `inReplyToMessageId`, a self-foreign key, unique `(caseId, clientRequestId)`, and unique non-null reply linkage. Assert no existing column becomes non-null.

- [ ] **Step 2: Update Prisma schema and migration**

Use named self-relations such as `MessageReplies`. Keep both new fields nullable. Update `MessageRecord` with `clientRequestId: string | null` and `inReplyToMessageId: string | null`.

- [ ] **Step 3: Write failing repository idempotency/ownership tests**

Cover:

- same case/request id returns the existing user message;
- same request id in another case is independent;
- assistant save requires an owned user message;
- assistant save returns the existing reply on uniqueness conflict;
- cross-user retry lookup returns null;
- historical messages with null fields still list in order.

- [ ] **Step 4: Implement focused methods in `PrismaCaseRepository`**

Use owner checks inside transactions and catch Prisma `P2002` to load the existing row. Do not accept `userId` from payload-derived data. Keep `saveMessageOwned` temporarily only if other services/tests require it; migrate callers and remove it when unused.

```ts
saveUserMessageOwned(userId, caseId, {
  content: string,
  clientRequestId: string,
}): Promise<{ message: MessageRecord; created: boolean }>;

saveAssistantReplyOwned(userId, caseId, {
  inReplyToMessageId: string,
  content: string,
  provider: string,
  model: string,
}): Promise<{ message: MessageRecord; created: boolean }>;

findAssistantReplyOwned(
  userId: string,
  caseId: string,
  userMessageId: string,
): Promise<MessageRecord | null>;

findRetryableUserMessageOwned(
  userId: string,
  caseId: string,
  userMessageId: string,
): Promise<MessageRecord | null>;
```

- [ ] **Step 5: Generate Prisma and run tests**

Run: `npm run db:generate`

Run: `npm run db:validate`

Run: `npm run test:run -- src/repositories/prisma/chat-message-repository.test.ts src/services/conversation-memory-service.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260926010000_chat_delivery_recovery/migration.sql src/repositories/contracts.ts src/repositories/prisma/case-repository.ts src/repositories/prisma/chat-message-repository.test.ts
git commit -m "feat: make chat delivery idempotent"
```

### Task 4: Chat Service Failure Contract and Assistant Retry

**Files:**
- Modify: `src/services/chat-service.ts`
- Modify: `src/services/chat-service.test.ts`
- Modify: `src/domain/messages.ts`

**Interfaces:**
- Produces: `ChatService.sendMessage(userId, caseId, { content, clientRequestId })` and `retryAssistant(userId, caseId, userMessageId)`.
- Consumes: the new repository methods and existing memory/profile services.

- [ ] **Step 1: Write failing service tests**

Test successful authoritative user+assistant response, provider failure represented as a typed `ChatDeliveryError` containing only the persisted user record and safe error metadata, same client id avoiding a second provider call after a reply already exists, assistant-only retry, duplicate retry returning the existing reply, cross-user rejection, and profile/summary warnings after reply success.

- [ ] **Step 2: Add strict request schemas**

Extend `sendMessageSchema` with `clientRequestId: z.uuid()` and add `retryAssistantSchema`/UUID path validation as appropriate. Keep the 8,000-character content maximum.

- [ ] **Step 3: Refactor service around an existing user message**

Create a private `generateReplyForMessage(...)` method. Load context only after the user row is authoritative. On provider failure, throw a domain error carrying a serializable `persistedUserMessage` but never the original provider body. On retry, verify the target is a user message in the owned case and has no reply before generation.

- [ ] **Step 4: Run focused tests**

Run: `npm run test:run -- src/services/chat-service.test.ts src/domain/messages.test.ts`

Expected: PASS (create `src/domain/messages.test.ts` if schema coverage is not already located elsewhere).

- [ ] **Step 5: Commit**

```bash
git add src/services/chat-service.ts src/services/chat-service.test.ts src/domain/messages.ts src/domain/messages.test.ts
git commit -m "feat: retry assistant responses safely"
```

### Task 5: Thin Message APIs and Browser Reconciliation

**Files:**
- Modify: `src/app/api/cases/[caseId]/messages/route.ts`
- Create: `src/app/api/cases/[caseId]/messages/[messageId]/retry/route.ts`
- Create: `src/app/api/cases/[caseId]/messages/route.test.ts`
- Create: `src/app/api/cases/[caseId]/messages/[messageId]/retry/route.test.ts`
- Modify: `src/components/chat/case-workspace.tsx`
- Modify: `src/components/chat/case-workspace.test.tsx`

**Interfaces:**
- HTTP create success returns `{ userMessage, assistantMessage, profile, status, warnings }`.
- HTTP provider failure returns a safe non-2xx body containing `{ persistedUserMessage, retryable: true }`.
- Retry success returns the same assistant/profile/status shape without inserting a user message.

- [ ] **Step 1: Write failing route authorization/contract tests**

Mock authentication/services following existing API conventions. Test invalid ids/input, unauthenticated access, owned success, cross-user service error, and safe persisted-message error serialization. The retry route must ignore any payload user/case/message content.

- [ ] **Step 2: Implement thin routes**

Keep `requireUser`, `parseCaseId`, Zod parsing, service call, and `errorResponse`. Add a focused response helper only if necessary to serialize `ChatDeliveryError`; do not weaken global error handling.

- [ ] **Step 3: Write failing UI reconciliation tests**

Cover optimistic user rendering before fetch resolves, replacement with authoritative user id, assistant append, persisted user retained and draft cleared on provider failure, **Retry response** action, retry success, prevention of duplicate sends, and transport failure retaining a clear recoverable state.

- [ ] **Step 4: Implement client id and retry state**

Generate `crypto.randomUUID()` once per send. Add the optimistic message immediately. On successful response, reconcile by local request id; on provider failure, replace it with `persistedUserMessage` and show retry. Keep only one pending operation at a time. Retry calls the new endpoint using the persisted message id.

- [ ] **Step 5: Run route and UI tests**

Run: `npm run test:run -- 'src/app/api/cases/[caseId]/messages/route.test.ts' 'src/app/api/cases/[caseId]/messages/[messageId]/retry/route.test.ts' src/components/chat/case-workspace.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add 'src/app/api/cases/[caseId]/messages/route.ts' 'src/app/api/cases/[caseId]/messages/route.test.ts' 'src/app/api/cases/[caseId]/messages/[messageId]/retry/route.ts' 'src/app/api/cases/[caseId]/messages/[messageId]/retry/route.test.ts' src/components/chat/case-workspace.tsx src/components/chat/case-workspace.test.tsx
git commit -m "fix: reconcile persisted chat failures"
```

### Task 6: Concise Provider-Neutral Intake Output and Groq Errors

**Files:**
- Modify: `src/ai/interfaces/chat-provider.ts`
- Modify: `src/ai/providers/groq-chat-provider.ts`
- Modify: `src/ai/providers/groq-client.ts`
- Modify: `src/ai/providers/groq-providers.test.ts`
- Modify: `src/ai/prompts/intake.ts`
- Modify: `src/services/chat-service.test.ts`

**Interfaces:**
- Adds `ChatInput.maxOutputTokens?: number`.
- Adds `GroqClient.complete(messages, options?: { structured?: boolean; maxOutputTokens?: number })` while updating structured callers explicitly.

- [ ] **Step 1: Write failing provider request/error tests**

Assert `max_tokens` is sent only when provided and valid, structured response format remains unchanged, timeout maps to `PROVIDER_TIMEOUT`, 429 to `PROVIDER_RATE_LIMITED`, 401/403 to `PROVIDER_CONFIGURATION`, 5xx to retryable `PROVIDER_UNAVAILABLE`, and other non-OK responses to a safe generic category. Never assert/log response bodies.

- [ ] **Step 2: Implement the provider-neutral limit and normalized errors**

Validate the limit inside the Groq boundary (positive integer, conservative maximum). Update `GroqStructuredProvider` for the new options signature. Keep the fixed API origin and timeout.

- [ ] **Step 3: Pin the concise intake prompt and service input**

Add exact prompt rules for two-to-four short sentences, one question, no broad legal lecture, and no table unless requested. In `ChatService`, pass a fixed application limit such as 300 output tokens; test the provider received it.

- [ ] **Step 4: Run provider and chat tests**

Run: `npm run test:run -- src/ai/providers/groq-providers.test.ts src/services/chat-service.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ai/interfaces/chat-provider.ts src/ai/providers/groq-chat-provider.ts src/ai/providers/groq-client.ts src/ai/providers/groq-providers.test.ts src/ai/providers/groq-structured-provider.ts src/ai/prompts/intake.ts src/services/chat-service.test.ts
git commit -m "fix: keep legal intake responses concise"
```

### Task 7: Migration, Visual, and Production Verification

**Files:**
- Modify: `README.md`
- Modify files above only if verification exposes a defect.

**Interfaces:**
- Produces: verified deployable chat behavior and documented recovery semantics.

- [ ] **Step 1: Apply migration to a disposable/test PostgreSQL database**

Run `npm run db:migrate` with explicit test `DATABASE_URL`/`DIRECT_URL`. Inspect constraints and verify historical null rows remain readable.

- [ ] **Step 2: Run all static and automated checks**

```bash
npm run db:generate
npm run db:validate
npm run typecheck
npm run lint
npm run test:run
npm run build
```

Expected: every command exits 0 and all pre-existing tests still pass.

- [ ] **Step 3: Run production startup smoke**

Start `npm run start`, request `/login`, and verify HTTP 200. Do not claim authenticated chat without completing actual Supabase authentication.

- [ ] **Step 4: Perform browser chat smoke**

With real Supabase/Groq configuration, verify bold, lists, GFM tables, safe links, long-history inner scrolling, concise replies, a forced/observed provider failure retaining the persisted user message, retry creating exactly one assistant reply, and refresh preserving both.

- [ ] **Step 5: Update README**

Document Markdown support, message recovery behavior, the assistant retry endpoint, and the remaining explicit deferral of uploads/OCR.

- [ ] **Step 6: Commit**

```bash
git add README.md
git commit -m "docs: document hardened chat behavior"
```
