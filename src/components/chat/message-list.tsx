"use client";

import { useEffect, useRef } from "react";

import { MessageContent } from "@/components/chat/message-content";

export interface ChatMessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
  clientRequestId?: string | null;
  inReplyToMessageId?: string | null;
}

export function MessageList({ messages }: { messages: ChatMessageView[] }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="empty-chat">
        <p>Start with what happened.</p>
        <span>Share the situation in your own words. NyaayVaad will help organise the important details.</span>
      </div>
    );
  }

  return (
    <div className="message-list" aria-live="polite">
      {messages.map((message) => (
        <article
          className={`message ${message.role.toLowerCase()}`}
          data-message-id={message.id}
          key={message.id}
        >
          <p className="message-author">{message.role === "USER" ? "You" : "NyaayVaad"}</p>
          <MessageContent content={message.content} />
        </article>
      ))}
      <div ref={endRef} />
    </div>
  );
}
