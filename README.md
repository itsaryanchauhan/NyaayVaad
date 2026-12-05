# NyaayVaad

A private workspace for organising legal matters, researching Indian legal sources, and preparing reports with inspectable citations.

Describe what happened, review the captured facts, explore relevant sources, and download a report to discuss with a lawyer.

## Features

- **Case conversations:** guided intake with a saved timeline, case summary and explicit fact confirmation.
- **Document attachments:** extract text from PDF, DOCX and TXT files to support your account of events.
- **Legal research:** search a preloaded collection of Indian judgments and statutory provisions, with optional Indian Kanoon integration.
- **Source-linked reports:** inspect supporting passages, review limitations, browse report versions and export a PDF.
- **Private workspaces:** authenticated, owner-scoped access to cases, documents and reports.

## Stack

Next.js 16 · React · TypeScript · PostgreSQL / pgvector · Prisma · Supabase Auth · Groq · Gemini · PDFKit

Retrieval uses local BGE embeddings. Groq handles intake and query planning; Gemini generates reports and performs separate claim-support checks.

## Run locally

You will need Node.js 22, a Supabase project with Email/Password authentication, PostgreSQL with pgvector, and Groq and Gemini API credentials.

```sh
nvm use
npm ci
cp .env.example .env.local
```

Fill in `.env.local` using the descriptions in [`.env.example`](.env.example). At minimum, configure:

| Configuration | Variables |
| --- | --- |
| Supabase authentication | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Database connections | `DATABASE_URL`, `DIRECT_URL` |
| Intake and query planning | `GROQ_API_KEY`, `GROQ_CHAT_MODEL`, `GROQ_STRUCTURED_MODEL` |
| Report generation and verification | `GEMINI_API_KEY`, `REPORT_MODEL`, `REPORT_VERIFICATION_MODEL` |

`DATABASE_URL` is the pooled runtime connection. `DIRECT_URL` is the direct or session connection used for migrations and ingestion. Keep credentials server-side; only the Supabase URL and publishable key are browser configuration.

Then initialise the database and start the app:

```sh
npm run db:generate
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). Configure Supabase's site URL and allowed authentication redirect URLs for your local and deployed origins.

## Prepare the research collection

The default `RESEARCH_SOURCE_MODE=preloaded_corpus` searches documents already ingested into PostgreSQL. An empty database needs a collection before research can return evidence.

1. Save source documents in the gitignored `corpus-private/` directory.
2. Create a manifest using the structure in [`docs/corpus-manifest.example.json`](docs/corpus-manifest.example.json), replacing its illustrative entries with actual source metadata.
3. Ingest the collection:

```sh
npm run corpus:ingest -- --manifest corpus-private/manifest.json
```

Ingestion uses `DIRECT_URL`, downloads the local embedding model on first use, and stores document passages with 384-dimensional vectors. Only documents marked `PUBLIC` and successfully ingested participate in normal retrieval.

For on-demand Indian Kanoon access, set `RESEARCH_SOURCE_MODE=live_indian_kanoon` and configure `INDIAN_KANOON_API_TOKEN`. The preloaded mode does not require that token.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Generate the Prisma client and build the application |
| `npm start` | Serve a production build |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint |
| `npm run test:run` | Run the test suite |
| `npm run db:migrate` | Apply database migrations |

## Deployment

For Vercel, use Node.js 22 and configure the environment variables from `.env.example` for each deployment environment you use. Preview deployments need their own configuration; Production variables are not automatically available to Preview.

Set `ONNXRUNTIME_NODE_INSTALL=skip` before dependency installation to avoid downloading unnecessary GPU libraries. The query embedding model needs writable cache storage and sufficient server memory. Run corpus ingestion separately from the deployment build.

Apply database migrations through `DIRECT_URL`. The configured function duration is 300 seconds; research and report requests can still fail if providers are unavailable or exceed their time budgets.

## Scope and limitations

NyaayVaad provides legal information and research assistance, not legal advice. Its collection is not comprehensive, and automated support checks do not guarantee correctness or establish that an authority remains applicable. Review important findings with a qualified lawyer.

Scanned PDFs requiring OCR and password-protected documents are not supported. Source coverage and external provider availability affect research and report results.
