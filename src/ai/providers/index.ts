import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import { GroqChatProvider } from "@/ai/providers/groq-chat-provider";
import { GroqStructuredProvider } from "@/ai/providers/groq-structured-provider";
import { getServerEnv } from "@/lib/env/server";

export function createChatProvider(): ChatProvider {
  const environment = getServerEnv();
  return new GroqChatProvider({
    apiKey: environment.GROQ_API_KEY,
    model: environment.GROQ_CHAT_MODEL,
  });
}

export function createStructuredProvider(): StructuredProvider {
  const environment = getServerEnv();
  return new GroqStructuredProvider({
    apiKey: environment.GROQ_API_KEY,
    model: environment.GROQ_STRUCTURED_MODEL,
  });
}
