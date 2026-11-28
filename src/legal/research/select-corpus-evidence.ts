import type { RetrievedEvidence } from "@/repositories/contracts";

// These are retrieval hints, never a determination that a passage is a holding.
// Keep the adjustment small so court-language cannot rescue a remote semantic hit.
function isStatutoryText(item: RetrievedEvidence) {
  return !item.court && /^Section\s+\d+\s+in\s+/i.test(item.title ?? "");
}

function passageScore(item: RetrievedEvidence) {
  const text = item.content ?? "";
  const submissions = (text.match(/\b(?:it was contended|counsel (?:submitted|contended|argued)|plaintiff (?:alleged|averred)|in the plaint)\b/gi) ?? []).length;
  const reasoning = /\b(?:in (?:our|my) view|we (?:hold|find|conclude)|I (?:hold|find)|we are of the (?:view|opinion))\b/i.test(text);
  return item.semanticScore + (reasoning ? .025 : 0) - (submissions >= 2 ? .025 : 0);
}

/** Fuse individual searches while reserving room for their different research questions. */
export function selectCorpusEvidence(
  pools: RetrievedEvidence[][],
  options: { topK: number; documentLimit: number; coverageWindow?: number },
): RetrievedEvidence[] {
  pools = pools.map(pool => [...pool].sort((a, b) => passageScore(b) - passageScore(a) || b.semanticScore - a.semanticScore || a.chunkId.localeCompare(b.chunkId)));
  const fused = new Map<string, { evidence: RetrievedEvidence; score: number }>();
  for (const pool of pools) {
    const seen = new Set<string>();
    for (const [rank, item] of pool.entries()) {
      if (seen.has(item.chunkId)) continue;
      seen.add(item.chunkId);
      const previous = fused.get(item.chunkId);
      fused.set(item.chunkId, {
        evidence: previous && previous.evidence.semanticScore > item.semanticScore ? previous.evidence : item,
        score: (previous?.score ?? 0) + 1 / (60 + rank + 1),
      });
    }
  }
  const ranked = [...fused.values()].sort((a, b) =>
    b.score - a.score || b.evidence.semanticScore - a.evidence.semanticScore ||
    a.evidence.chunkId.localeCompare(b.evidence.chunkId),
  ).map(({ evidence }) => evidence);
  const selected: RetrievedEvidence[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const statutoryDocuments = new Set<string>();
  const eligible = (item: RetrievedEvidence) => selected.length < options.topK &&
    (!isStatutoryText(item) || statutoryDocuments.has(item.documentId) || statutoryDocuments.size < 3) &&
    !seen.has(item.chunkId) && (counts.get(item.documentId) ?? 0) < 2 &&
    (counts.has(item.documentId) || counts.size < options.documentLimit);
  const add = (item: RetrievedEvidence) => {
    if (!eligible(item)) return;
    selected.push(fused.get(item.chunkId)!.evidence);
    seen.add(item.chunkId);
    if (isStatutoryText(item)) statutoryDocuments.add(item.documentId);
    counts.set(item.documentId, (counts.get(item.documentId) ?? 0) + 1);
  };
  // Only the leading results can reserve space: diversity must not promote a remote tail hit.
  for (const pool of pools) {
    const leading = pool.slice(0, options.coverageWindow ?? 5);
    const candidate = leading.find(item => eligible(item) && !counts.has(item.documentId)) ?? leading.find(eligible);
    if (candidate) add(candidate);
  }
  const leadingIds = new Set(pools.flatMap(pool => pool.slice(0, options.coverageWindow ?? 5).map(item => item.chunkId)));
  for (const item of ranked) if (leadingIds.has(item.chunkId) && !counts.has(item.documentId)) add(item);
  for (const item of ranked) add(item);
  return selected;
}
