import { describe, expect, it } from "vitest";
import type { RetrievedEvidence } from "@/repositories/contracts";
import { selectCorpusEvidence } from "./select-corpus-evidence";

function hit(chunkId: string, documentId: string, semanticScore = .8) {
  return { chunkId, documentId, semanticScore } as RetrievedEvidence;
}

describe("multi-query evidence selection", () => {
  it("does not promote remote new documents ahead of stronger follow-up passages", () => {
    const result = selectCorpusEvidence([[hit("a1", "a", .95), hit("a2", "a", .94), hit("b1", "b", .2), hit("c1", "c", .1)]], { topK: 3, documentLimit: 3, coverageWindow: 1 });
    expect(result.map(x => x.chunkId)).toEqual(["a1", "a2", "b1"]);
  });
  it("preserves distinct issue coverage rather than letting one repeated topic fill the budget", () => {
    const repeated = [hit("renewal-1", "renewal"), hit("renewal-2", "renewal")];
    const notice = hit("notice-1", "notice"), procedure = hit("procedure-1", "procedure");
    const result = selectCorpusEvidence([repeated, [...repeated, notice], [procedure, ...repeated]], { topK: 3, documentLimit: 3 });
    expect(result.map(x => x.chunkId)).toContain("notice-1");
    expect(result.map(x => x.chunkId)).toContain("procedure-1");
    expect(new Set(result.map(x => x.chunkId)).size).toBe(result.length);
  });
  it("prefers a similarly relevant court reasoning passage over submissions without promoting irrelevant holdings", () => {
    const argument = { ...hit("argument", "a", .82), content: "It was contended by counsel that the notice was invalid. Learned counsel submitted that rent was accepted." };
    const holding = { ...hit("holding", "a", .81), content: "In our view the notice must be read as a whole. We hold that the objection fails for the reasons given." };
    const remote = { ...hit("remote", "b", .2), content: "We hold that the appeal is dismissed." };
    const result = selectCorpusEvidence([[argument, holding, remote]], { topK: 1, documentLimit: 1 });
    expect(result[0]?.chunkId).toBe("holding");
  });
  it("limits documents and passages per document deterministically", () => {
    const pools = [[hit("a1", "a"), hit("a2", "a"), hit("a3", "a"), hit("b1", "b"), hit("c1", "c")]];
    const result = selectCorpusEvidence(pools, { topK: 8, documentLimit: 2 });
    expect(new Set(result.map(x => x.documentId)).size).toBe(2);
    expect(result.filter(x => x.documentId === "a")).toHaveLength(2);
    expect(selectCorpusEvidence(pools, { topK: 8, documentLimit: 2 })).toEqual(result);
  });
});
