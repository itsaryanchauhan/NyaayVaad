"use client";

import { SendHorizontal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";

interface MessageComposerProps {
  value: string;
  pending: boolean;
  onChange(value: string): void;
  onSubmit(): void;
  attachments?: React.ReactNode;
  blocked?: boolean;
}

export function MessageComposer({
  value,
  pending,
  onChange,
  onSubmit,
  attachments,
  blocked = false,
}: MessageComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const wasPending = useRef(pending);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const resize = () => {
      input.style.height = "auto";
      input.style.height = `${input.scrollHeight}px`;
    };
    resize();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(composerRef.current!);
    return () => observer?.disconnect();
  }, [value]);
  useEffect(() => {
    if (
      wasPending.current &&
      !pending &&
      (document.activeElement === document.body ||
        composerRef.current?.contains(document.activeElement))
    ) {
      inputRef.current?.focus({ preventScroll: true });
    }
    wasPending.current = pending;
  }, [pending]);
  return (
    <div className="composer" ref={composerRef}>
      <div className="composer-surface">
        {attachments}
        <label htmlFor="case-message" className="sr-only">
          Message
        </label>
        <textarea
          id="case-message"
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (!pending && !blocked && value.trim()) onSubmit();
            }
          }}
          maxLength={8_000}
          placeholder="Describe what happened, or answer the question above…"
          rows={2}
          readOnly={pending}
          aria-busy={pending}
        />
        <div className="composer-footer">
          <span>Enter to send · Shift + Enter for a new line</span>
          <button
            className="primary-button"
            type="button"
            onClick={onSubmit}
            disabled={pending || blocked || !value.trim()}
          >
            <span>{pending ? "Sending…" : "Send message"}</span>
            {!pending ? <SendHorizontal size={14} aria-hidden="true" /> : null}
          </button>
        </div>
      </div>
    </div>
  );
}
