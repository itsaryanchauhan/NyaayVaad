import { z } from "zod";

export const caseIdSchema = z.uuid();

export const createCaseSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
  })
  .strict();

export const onboardingSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
  })
  .strict();

export type CreateCaseInput = z.infer<typeof createCaseSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
