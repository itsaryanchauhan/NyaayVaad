# NyaayVaad ⚖️

**Turn a legal concern into a structured case, traceable research, and a citation-grounded report.**

NyaayVaad is an AI-assisted workspace for Indian legal research. It helps users clarify facts and their desired outcome, confirm a structured case profile, research relevant sources, and inspect the evidence behind a versioned report.

> Legal information and research assistance only. NyaayVaad is not a court, a legal determination, or a substitute for professional representation. Model verification does not guarantee legal correctness.

[Live app](https://trynyaayvaad.vercel.app/) · [Setup](#getting-started) · [Architecture](#architecture) · [Operations](docs/operations.md) · [Demo walkthrough](docs/demo-walkthrough.md)

## What you can do

- **Build a case through conversation.** Groq-powered intake maintains a structured case profile; users review and confirm the current facts before research starts.
- **Bring supporting documents.** Attach PDF, DOCX, or TXT files. The server extracts text locally and persists normalized text and metadata rather than uploaded binaries.
- **Research with traceable evidence.** Search a preloaded legal corpus or use optional live Indian Kanoon access. BGE embeddings and pgvector connect results to persisted source passages.
- **Inspect report claims and citations.** Gemini generates structured reports from selected evidence. Separate verification checks references, quotes, and semantic support before a report is saved.
- **Keep report history.** Regeneration creates a new version; profile changes mark older reports as stale. Failed regeneration preserves the previous successful report.
- **Export a private PDF.** Authenticated downloads render the saved report with citations and Latin/Devanagari fonts.

Case access is authenticated and owner-scoped. Research and report jobs use PostgreSQL leases, with retry and recovery controls in the workspace.

## How it works

```mermaid
flowchart LR
  A[Conversation and attachments] --> B[Review and confirm case profile]
  B --> C[Legal research]
  D[Preloaded corpus or Indian Kanoon] --> C
  C --> E[Persisted evidence passages]
  E --> F[Gemini report generation]
  F --> G[Separate claim verification]
  G --> H[Versioned report and citations]
  H --> I[Authenticated PDF]
```

Confirmation is the intake checkpoint. The substantive workflow continues through research, report generation, evidence inspection, and export.

## Architecture

| Layer | Implementation |
| --- | --- |
| Application | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 |
| Authentication | Supabase email/password authentication |
| Persistence | PostgreSQL, Prisma 7, pgvector; owner checks and RLS policies |
| Intake | Groq chat and structured profile extraction |
| Retrieval | Transformers.js, `Xenova/bge-small-en-v1.5`, 384-dimensional vectors |
| Reports | Gemini structured generation, separate claim verification, PDFKit |
| Job execution | PostgreSQL claims/leases, triggered with Next.js `after()` |

Report generation consumes persisted research evidence rather than performing new retrieval. Citation URLs come from stored source metadata. The PDF renderer uses the saved report without calling an AI provider.

```text
src/app/          Pages and authenticated API routes
src/services/     Intake, research, evidence, verification, report orchestration
src/ai/           Provider adapters and embeddings
src/repositories/ Persistence contracts and Prisma implementations
prisma/           Database schema and migrations
scripts/          Operator corpus ingestion
docs/            Operations, designs, validation records, demo scenarios
```

## Getting started

### Prerequisites

- Node.js 22 (`.nvmrc` pins 22.23.2), npm, and optionally nvm.
- A Supabase project with email/password authentication and PostgreSQL with pgvector support.
- Groq and Gemini API credentials and access to the configured models.
- Memory and writable cache space for the local BGE model; its initial load requires a download.

```bash
git clone https://github.com/itsaryanchauhan/NyaayVaad.git
cd NyaayVaad
nvm use
npm ci
cp .env.example .env.local
```

Fill in `.env.local` using [.env.example](.env.example):

| Configuration | Required values |
| --- | --- |
| Supabase | Project URL and browser-safe publishable key |
| Database | `DATABASE_URL` for runtime pooling; `DIRECT_URL` for migrations and ingestion |
| Intake | `GROQ_API_KEY`, available `GROQ_CHAT_MODEL` and `GROQ_STRUCTURED_MODEL` |
| Reports | `GEMINI_API_KEY`, available `REPORT_MODEL` and `REPORT_VERIFICATION_MODEL` |
| Research | `RESEARCH_SOURCE_MODE=preloaded_corpus` by default |

Keep provider keys server-side. The example credentials are placeholders. Prisma reads `.env.local` before `.env`; host-supplied variables take precedence.

```bash
npm run db:generate
npm run db:validate
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`. Configure Supabase Site URL and callback allowlists for `/auth/callback?next=/onboarding` and `/auth/callback?next=/reset-password`. Signup email delivery depends on your Supabase SMTP configuration.

### Populate research sources

The repository does not include the private corpus or a populated database. Before researching in the default mode, prepare trusted public source files using [the manifest example](docs/corpus-manifest.example.json) and follow the [corpus preparation and ingestion guide](docs/operations.md#preloaded-legal-corpus-for-deployment).

```bash
npm run corpus:ingest -- --manifest corpus-private/manifest.json
```

This operator command uses `DIRECT_URL`. Only documents classified `PUBLIC` enter normal retrieval. Optional live research requires `RESEARCH_SOURCE_MODE=live_indian_kanoon` and a valid `INDIAN_KANOON_API_TOKEN`.

## Verification and deployment

```bash
npm run db:validate
npm run db:generate
npm run typecheck
npm run lint
npm run test:run
npm run build
npm run start
```

Standard tests mock external paid APIs. Database and local embedding integration tests are opt-in; see [verification instructions](docs/operations.md#verification). Passing mocked tests does not establish live provider availability.

For Vercel, use Node.js 22, Fluid compute, and the environment configuration in [the deployment guide](docs/operations.md#vercel). Set `ONNXRUNTIME_NODE_INSTALL=skip` before dependency installation to avoid unnecessary GPU runtime downloads. Migrate the database and ingest the corpus separately from application deployment.

## Current limitations

- This is a focused research prototype. Corpus coverage is limited; an empty or weak retrieval result cannot establish that no applicable law exists.
- Fresh reports depend on provider availability, quotas, model access, hosting time limits, and sufficient supporting evidence. Unsupported claims fail verification rather than being published.
- The [demo walkthrough](docs/demo-walkthrough.md) records historical verification and synthetic scenarios. Saved cases require their owning account; its deployment and corpus counts are not a current availability guarantee.
- Scanned/image-only PDFs require OCR, which is not implemented. Images, legacy DOC, and password-protected documents are unsupported.
- There is no automatic research refresh, dedicated background worker, public report sharing, or collaborative report editing.
- Review source passages and consult a qualified lawyer before relying on a report for a legal decision.

## Documentation

- [Operations and implementation reference](docs/operations.md): environment, corpus, recovery, authorization, API, PDF, and integration checks.
- [Demo walkthrough](docs/demo-walkthrough.md): synthetic intake prompts and historical verification notes.
- [Research quality validation](docs/research-quality-validation-2026-11-28.md): corpus coverage and grounding evidence.
- [Design records](docs/superpowers/specs/) and [implementation plans](docs/superpowers/plans/): historical rationale and implementation context.
