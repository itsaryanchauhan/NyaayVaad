-- Compatible revision-aware application deployed before removing legacy uniqueness.
-- Keep the partial unique current-result index and all historical result/evidence rows.
DROP INDEX "ResearchResult_researchJobId_key";
DROP INDEX "ResearchResult_caseId_key";
