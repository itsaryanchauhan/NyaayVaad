"use client";

import { ArrowUpRight, CheckCircle2, FileText, Scale } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { MessageContent } from "@/components/chat/message-content";

export interface ChatMessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
  clientRequestId?: string | null;
  inReplyToMessageId?: string | null;
  attachments?: Array<{ id: string; originalName: string }>;
}

export function MessageList({
  messages,
  intakeReady = false,
  assistantPending = false,
  workflow,
  starterPrompts,
  onStarterPrompt,
}: {
  messages: ChatMessageView[];
  intakeReady?: boolean;
  assistantPending?: boolean;
  workflow?: ReactNode;
  starterPrompts?: string[];
  onStarterPrompt?: (prompt: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    const list = listRef.current;
    if (list && nearBottomRef.current) list.scrollTo?.({ top: list.scrollHeight });
  }, [messages, intakeReady, assistantPending]);

  if (messages.length === 0) {
    return (
      <div className="empty-chat">
        <div className="empty-chat-badge" aria-hidden="true">
          <Scale size={22} />
        </div>
        <p className="empty-chat-kicker">Case intake</p>
        <p>Start with what happened.</p>
        <span>Share the situation in your own words. NyaayVaad will help organise the important details.</span>
        {starterPrompts?.length ? (
          <div className="starter-prompts">
            <span className="starter-prompts-label">Or pick a starting point</span>
            <div className="starter-prompt-grid" aria-label="Example starting points">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="starter-prompt"
                  onClick={() => onStarterPrompt?.(prompt)}
                >
                  <span>{prompt}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="message-list"
      aria-live="polite"
      onScroll={(event) => {
        const list = event.currentTarget;
        nearBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight <= 96;
      }}
    >
      {messages.map((message) => (
        <article
          className={`message ${message.role.toLowerCase()}`}
          data-message-id={message.id}
          key={message.id}
        >
          <p className="message-author">{message.role === "USER" ? "You" : "NyaayVaad"}</p>
          <MessageContent content={message.content} />
          {message.attachments?.length ? (
            <div className="message-attachments">
              {message.attachments.map((attachment) => (
                <span className="attachment-chip" key={attachment.id}>
                  <FileText size={12} aria-hidden="true" />
                  <span>{attachment.originalName}</span>
                </span>
              ))}
            </div>
          ) : null}
        </article>
      ))}
      {assistantPending ? (
        <article className="message assistant assistant-pending" role="status" aria-label="Assistant is responding">
          <p className="message-author">NyaayVaad</p>
          <span>NyaayVaad is reviewing your message</span>
          <span className="thinking-dots" aria-hidden="true">…</span>
        </article>
      ) : null}
      {workflow}
      {intakeReady ? (
        <aside className="intake-ready-message" role="status" aria-label="Intake complete">
          <strong>
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Intake complete</span>
          </strong>
          <span>Enough information has been collected to begin legal research.</span>
        </aside>
      ) : null}
    </div>
  );
}
