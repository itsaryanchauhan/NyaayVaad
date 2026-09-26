export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatInput {
  system: string;
  messages: ChatMessage[];
}

export interface ChatOutput {
  content: string;
  provider: string;
  model: string;
}

export interface ChatProvider {
  generate(input: ChatInput): Promise<ChatOutput>;
}
