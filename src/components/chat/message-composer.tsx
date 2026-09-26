"use client";

interface MessageComposerProps {
  value: string;
  pending: boolean;
  onChange(value: string): void;
  onSubmit(): void;
}

export function MessageComposer({ value, pending, onChange, onSubmit }: MessageComposerProps) {
  return (
    <div className="composer">
      <label htmlFor="case-message" className="sr-only">Message</label>
      <textarea
        id="case-message"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSubmit();
          }
        }}
        maxLength={8_000}
        placeholder="Describe what happened, or answer the question above…"
        rows={3}
        disabled={pending}
      />
      <div className="composer-footer">
        <span>Enter to send · Shift + Enter for a new line</span>
        <button
          className="primary-button"
          type="button"
          onClick={onSubmit}
          disabled={pending || !value.trim()}
        >
          {pending ? "Sending…" : "Send message"}
        </button>
      </div>
    </div>
  );
}
