# NyaayVaad v2 Milestone 1 Design

## Scope

Milestone 1 delivers one durable vertical slice: Supabase signup/login, onboarding, case creation, persistent AI intake chat, incremental structured CaseProfile maintenance, readiness scoring, and rolling conversation memory. Legal research and every downstream retrieval or report feature remain out of scope.

## Application shape

Use one Next.js 16 App Router application with strict TypeScript and Tailwind CSS. Keep boundaries inside `src/`: UI and route handlers call application services; services call repositories and provider interfaces; adapters contain Prisma, Supabase, and Groq details. Route handlers authenticate, validate, authorize through scoped service calls, and translate domain errors to safe HTTP responses.

The application uses Node.js runtime for Prisma and Groq work. `proxy.ts` refreshes Supabase cookies and performs optimistic navigation redirects only. Every protected server component, route handler, and service obtains the authenticated user independently; proxy behavior is never an authorization boundary.

## Authentication and onboarding

Use `@supabase/ssr` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. No service-role credential exists in application configuration. Signup uses email and password; environments with email confirmation enabled show a check-email result, while confirmed sessions proceed to onboarding. Login establishes the cookie-backed session. Logout is a server action.

`Profile.userId` equals the Supabase Auth UUID. Authenticated users without a profile or with `onboardingDone=false` are sent to onboarding. Completing onboarding validates and stores a trimmed display name. Authenticated, onboarded users are sent away from auth/onboarding pages to the dashboard.

## Data model

- `Profile`: user identity mirror, name, onboarding flag, timestamps.
- `Case`: UUID, owner UUID, title, `INTAKE | READY_FOR_RESEARCH`, timestamps.
- `CaseProfile`: one-to-one with Case; nullable issue, jurisdiction, facts, desired outcome; a confidence from 0 to 1 for each value; completeness from 0 to 1; timestamps.
- `Message`: UUID, Case relation, `USER | ASSISTANT`, content, optional provider/model metadata, timestamp.
- `ConversationSummary`: one-to-one with Case; summary text, optional summarized-through Message relation, timestamps.

Deleting a case cascades to its profile, messages, and summary. User IDs are indexed. Messages use `(caseId, createdAt, id)` ordering. Case titles and message contents have application-level length limits.

Prisma migration SQL creates the schema plus RLS policies based on `auth.uid()` for future direct user-scoped Supabase Data API access. The Prisma runtime role may use `BYPASSRLS`; therefore Prisma-backed application authorization is enforced by mandatory owner-scoped repository queries and is the primary control.

## Database connections

`DATABASE_URL` is the pooled runtime URL. For Supavisor transaction mode this is normally port 6543 and includes the parameters required by the installed Prisma version, including `pgbouncer=true` when applicable. `DIRECT_URL` is the session/direct URL used by Prisma CLI migration tooling through `prisma.config.ts`. Documentation explicitly treats these as separate responsibilities.

## AI boundaries

`ChatProvider.generate(ChatInput): Promise<ChatOutput>` produces intake replies. `StructuredProvider.generateStructured<T>(StructuredInput<T>): Promise<T>` accepts a Zod schema and returns only validated data. Groq adapters implement these interfaces through the OpenAI-compatible HTTP API, use environment-configured models, parse errors into typed provider failures, and identify rate limiting separately.

Prompts live in dedicated modules. Structured state and conversation text are serialized into user-role content, never concatenated into system instructions. The intake system prompt asks naturally for important missing details, avoids mechanical interrogation, and states that the product organizes legal information rather than acting as a lawyer.

## Message transaction flow

1. Authenticate and validate the message.
2. Load the case through an owner-scoped query.
3. Persist the user message immediately.
4. Load CaseProfile, rolling summary, and recent messages.
5. Generate the assistant reply and persist it.
6. Attempt incremental profile extraction using the existing profile and the newly persisted exchange.
7. Validate the structured result, merge it conservatively, recalculate completeness, and update Case status when the configured threshold is met.
8. Attempt rolling summarization when the configured threshold is exceeded.
9. Return the persisted assistant message and current profile/case state.

If chat generation fails, the user message remains stored and the API returns a retryable safe error. If profile extraction or summarization fails after chat succeeds, the assistant response remains successful, prior structured state remains intact, and the response contains a non-sensitive warning. Malformed structured output is never stored.

## Profile merge and completeness

The extractor returns four `{ value, confidence }` entries and `completeness`, all strictly validated. A missing or blank candidate never clears an existing value. A conflicting candidate replaces an existing value only when it is explicit and its confidence is at least the configured merge floor or not lower than the existing confidence. Manual editing is deferred.

Application completeness is calculated deterministically from the four normalized field confidences, weighted toward facts and issue, and capped by field presence. The model-reported completeness is advisory and may not directly change status. The default readiness threshold is `0.8`, configurable through `CASE_PROFILE_READY_THRESHOLD`.

## Conversation memory

The context passed to providers contains the current CaseProfile, the saved summary, and the most recent configured messages. Once unsummarized messages exceed `CONVERSATION_SUMMARY_TRIGGER`, the summary provider receives the previous summary and the oldest unsummarized batch while the latest `CONVERSATION_RECENT_MESSAGE_LIMIT` messages remain verbatim. The summary checkpoint advances only after a valid summary succeeds.

## API and UI

Implement `GET /api/me`, `POST /api/onboarding`, `GET|POST /api/cases`, `GET /api/cases/[caseId]`, `GET /api/cases/[caseId]/profile`, and `GET|POST /api/cases/[caseId]/messages`.

Pages include login, signup, onboarding, dashboard, and case workspace. The dashboard lists owned cases and creates a case. The workspace shows persisted messages, a composer with duplicate-send prevention and error recovery, and a visible CaseProfile panel with readiness status. Client state is updated from API responses; navigation or refresh reloads canonical database state.

## Errors and security

Use typed domain errors for authentication, forbidden/not-found resources, validation, provider rate limit, provider failure, and persistence failure. Ownership failures return `404` to avoid disclosing another user's resource. API responses expose safe messages and stable codes, never stack traces or secrets.

Validate environment variables and all request bodies with Zod. Cap titles, names, messages, and provider output sizes. Do not log conversation bodies. Only publishable Supabase values enter client bundles. Provider keys and database URLs remain server-only.

## Testing and verification

Vitest unit tests cover CaseProfile schema validation, merge preservation and contradiction handling, deterministic completeness, memory window selection, provider parsing/failure mapping, and error serialization. Service tests use repository/provider fakes to prove owner IDs are propagated and cross-user reads are rejected. Route/UI behavior receives focused tests where meaningful.

Completion requires fresh runs of Prisma validation/generation, TypeScript, ESLint, tests, production build, and application startup. Migration and end-to-end signup/Groq verification run only if valid external credentials are available; otherwise they are reported as unverified.

## Environment variables

Required: `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `CHAT_PROVIDER`, `STRUCTURED_PROVIDER`, `GROQ_API_KEY`, `GROQ_CHAT_MODEL`, and `GROQ_STRUCTURED_MODEL`.

Optional with validated defaults: `CASE_PROFILE_READY_THRESHOLD=0.8`, `CASE_PROFILE_MERGE_CONFIDENCE_FLOOR=0.55`, `CONVERSATION_RECENT_MESSAGE_LIMIT=10`, and `CONVERSATION_SUMMARY_TRIGGER=16`.

## Deliberately deferred

Indian Kanoon, document ingestion, embeddings, pgvector, vector or hybrid search, RAG, Redis, BullMQ, research workers, Gemini, reports, citations, PDFs, payments, organizations, lawyer accounts, and collaboration are not implemented.
