import { z } from "zod";

export const sendMessageSchema = z
  .object({
    content: z.string().trim().min(1).max(8_000),
  })
  .strict();

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
