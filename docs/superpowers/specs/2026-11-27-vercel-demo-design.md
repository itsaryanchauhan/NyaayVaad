# Vercel demo readiness

## Goal
Deploy v2 to the user's existing Vercel account and demonstrate two reproducible synthetic cases through intake, confirmation, corpus research, verified report, and PDF download.

## Approach
Use the existing Next.js application, Supabase authentication/PostgreSQL, Groq intake, Gemini report/verification, and preloaded Indian Kanoon corpus. Prepare document vectors on the laptop; deployed research computes only the query vector with the same BGE model. This follows the existing corpus architecture. Live Indian Kanoon research adds a runtime dependency and its saved token currently fails authentication. Moving to a separate server adds hosting work the user has not requested; Vercel is their chosen host.

## Deployment work
Ensure clean builds generate the gitignored Prisma client. Configure sufficient function duration for existing after() jobs. Ensure the embedding cache can write under Vercel's temporary directory and preserve local caching. Verify traced PDF fonts and native inference dependencies in the deployment. Keep all server credentials in hosting environment variables and out of source control. Deploy to the existing account without purchasing a plan.

## Two demonstrations
Inspect the restored database first. Reuse authentic PUBLIC/INGESTED documents and stored vectors where suitable. Choose two synthetic intake scenarios based on actual corpus coverage; do not invent authorities or promise a legal outcome. If coverage is missing, obtain authentic public judgments, validate their source metadata, and ingest through the existing manifest CLI. Supply copyable intake text, expected workflow checkpoints, and traceable source links. Check both workflows against the public deployment, including PDF export, before describing them as working.

## Scope
Preserve authentication, owner isolation, evidence verification, and current UI. UI polish follows a working demo and requires a separate visual direction. Do not change Supabase access policies, fabricate corpus records, weaken verification to force reports, or expose existing case content publicly.

## External dependencies
Supabase project restoration is in progress. Vercel CLI authorization is pending. The saved Indian Kanoon token is invalid; it is unnecessary if the restored corpus already covers the demonstrations. Signup callback configuration must include the actual production origin.

## Verification
A clean build; lint, typecheck, and existing tests; actual local model inference; migration and corpus checks against the restored database; production auth, intake, confirmation, research, report/citation inspection, PDF download, and refresh persistence for both synthetic cases.
