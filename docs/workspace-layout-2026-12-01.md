# Focused case workspace — 1 December 2026

The case page now presents one task at a time through Conversation, Case details, Legal research and Final report tabs. Completed cases with a saved report open directly on Final report. The composer appears only in Conversation. Stateful panels remain mounted while hidden, preserving unsent drafts and active-job polling.

The large progress banner is now a compact disclosure. Repeated workflow cards were removed from the transcript; research and report actions live in their own panels. Report creation of another version is behind More report options, while Read report and Download PDF remain visible. The titlebar is quieter, reading widths are constrained, and case facts no longer compete with the conversation in an always-visible sidebar.

Research/report panels notify the workspace of refreshed snapshots and discard responses after unmount, retaining stale-update protection after intake revisions. Changing facts prevents regeneration from stale report evidence. In-panel navigation moves keyboard focus to its destination tab, and background research completion no longer replaces the view a user is working in.

Validation: 384 tests passed, 18 opt-in tests skipped; lint, typecheck through the production build, and production build passed. Signed-in local browser checks at desktop and 390px mobile widths showed one visible pane and no horizontal overflow. An unsent message survived switching between Conversation and Case details. Independent read-only review identified the focus issue, which was fixed and regression-tested.

## Provider failure investigated

The latest Employment dispute report job failed during GENERATION with PROVIDER_UNAVAILABLE. In the Gemini client this means an upstream HTTP 5xx remained after bounded retries. A minimal authenticated probe of the configured gemini-3.5-flash-lite model returned HTTP 200, but one full report retry also failed with PROVIDER_UNAVAILABLE. A successful small probe does not establish full report service recovery. No user facts or research were changed, and verification was not bypassed.

Future upstream 5xx failures now explain that the service is temporarily unavailable, saved facts/research remain intact, and retry is appropriate. Existing persisted job errors retain their original text. The external provider failure is not claimed resolved.

Production deployment `dpl_BtW3pYVaMUFH9AfLCzYCJjGKqmu1` reached READY at `https://nyvar.woodsel.app`. The original `https://nyaayvaad-v2.vercel.app` alias is maintained for existing demo links.

Post-deployment signed-in browser check on the original Vercel alias confirmed Final report is selected by default for the completed rehearsal, exactly one pane is visible, the composer is hidden, and More report options is present. Desktop 1280px and mobile 390px checks found no horizontal overflow.
