ALTER TABLE "CaseProfile"
  ADD COLUMN "confirmedAt" TIMESTAMPTZ(6),
  ADD COLUMN "confirmedHash" TEXT;
