# Case revisions and deeper reports

User-authorized: restore chat after report/back navigation; allow added information to repeat intake, confirmation, research and report generation in the same case; improve report depth without padding or citation quotas.

Material profile changes reopen intake and clear confirmation, while retaining old reports and their exact evidence. Running workers are fenced. Research results become immutable revisions with a current flag and profile hash; a new confirmed profile requires matching new research before report generation. Retry/start/regenerate paths enforce the same rule. Case locks and expected-profile hashes protect concurrent edits/claims. Old report versions stay readable and become stale when facts change.

Schema rollout uses additive fields/backfill first, then drops the old one-result uniqueness once the compatible app is deployed. No evidence deletion. New provider-side report planning evaluates supplied sources and requires governing rules, counterpositions/limits, case-specific reasoning and prospective actions for material issues. Old report schemas remain readable.

Tests: back-navigation transcript recovery; stale poll suppression; completed report→material edit→review/confirmation→research revision→new report version with old citation IDs retained; blocked stale report starts and fenced worker completions; semantic depth and source-role coverage. Validate a real AI repeat flow and deployed health. Broad redesign remains secondary.
