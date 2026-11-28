# Research/report quality and workspace correction

User-authorized scope: repair research/report substance before cosmetic redesign, using the two real AI demo flows. Correct truncated composer text, focus after reply, report status visibility and research-completion tab navigation.

Evidence: user case cd538513-e6db-4499-b63c-72e64edaad90 had14 candidate documents,9 selected and12 report-snapshot passages. All12 reached generation; generated claims citedonlyBharatBijlee and reused prose across sections. Corpus retrieval ignored individual query coverage by embedding all queries/profile in one input. Existing BharatBijlee metadata incorrectly saidDelhiHighCourt ratherthanDelhiDistrictCourt.

Approach: independently embed and search each complementary query, deduplicate and fuse ranks, preserve leading-query coverage and bounded source diversity. Use authentic API evidence to fill identified gaps, not a target count. Correct current source metadata. Reports need distinct section purposes and prospective case-specific actions, while retaining independent source verification and rejecting counsel submissions treated as holdings. Add bounded quality repair and reject repetitive or non-actionable output. Preserve old report schemas/versions.

Alternatives rejected: adding50arbitraryjudgments cannotfixgeneration; forcingminimumcitationcounts rewards irrelevant sources; relaxingverification would hide poorreports. Broad visualredesign deferred; applyfocusedworkspace fixes inexisting shell.

Validation: actualcurrenttenancyfacts (includingnotice20Nov2026 andunknownrent) andtheft/furtherinvestigation facts. Testrealquerygeneration, localBGE/PostgreSQL retrieval, Geminigenerationandverification, persistedreports andPDF; do not present mocked outputs as completion. Keepusercaseandpriorversionsintact. ScopedUIcomponentregressions, thenbrowserflowanddeploymentverification.
