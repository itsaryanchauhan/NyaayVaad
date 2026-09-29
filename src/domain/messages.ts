import { z } from "zod";

import { AppError, type SafeError } from "@/domain/errors";

export const sendMessageSchema = z
  .object({
    content: z.string().trim().min(1).max(8_000),
    clientRequestId: z.uuid(),
    attachmentIds: z.array(z.uuid()).max(3).default([]),
  })
  .strict()
  .superRefine((input, context) => {
    if (new Set(input.attachmentIds).size !== input.attachmentIds.length) {
      context.addIssue({ code: "custom", path: ["attachmentIds"], message: "Attachment ids must be unique" });
    }
  });

export const retryAssistantSchema = z
  .object({ messageId: z.uuid() })
  .strict();

export type SendMessageInput = z.input<typeof sendMessageSchema>;
export type RetryAssistantInput = z.infer<typeof retryAssistantSchema>;

export class ChatDeliveryError<TPersistedMessage = unknown> extends AppError {
  constructor(
    public readonly persistedUserMessage: TPersistedMessage,
    safeError: SafeError,
  ) {
    super(safeError.code, safeError.message, safeError.status, safeError.retryable);
    this.name = "ChatDeliveryError";
  }
}
