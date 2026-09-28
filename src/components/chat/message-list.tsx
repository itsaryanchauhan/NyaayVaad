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

export function MessageList({
  messages,
  intakeReady = false,
}: {
  messages: ChatMessageView[];
  intakeReady?: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [messages, intakeReady]);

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
      {intakeReady ? (
        <aside className="intake-ready-message" role="status" aria-label="Intake complete">
          <strong>Intake complete</strong>
          <span>Enough information has been collected to begin legal research.</span>
        </aside>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
