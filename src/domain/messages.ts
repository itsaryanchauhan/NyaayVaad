import { z } from "zod";

import { AppError, type SafeError } from "@/domain/errors";

export const sendMessageSchema = z
  .object({
    content: z.string().trim().min(1).max(8_000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const retryAssistantSchema = z
  .object({ messageId: z.uuid() })
  .strict();

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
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
