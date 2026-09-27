import type { ChatInput, ChatOutput, ChatProvider } from "@/ai/interfaces/chat-provider";
import { GroqClient, type GroqProviderConfig } from "@/ai/providers/groq-client";

export class GroqChatProvider implements ChatProvider {
  private readonly client: GroqClient;

  constructor(config: GroqProviderConfig) {
    this.client = new GroqClient(config);
  }

  async generate(input: ChatInput): Promise<ChatOutput> {
    const content = await this.client.complete([
      { role: "system", content: input.system },
      ...input.messages,
    ], { maxOutputTokens: input.maxOutputTokens });
    return { content, provider: "groq", model: this.client.model };
  }
}
