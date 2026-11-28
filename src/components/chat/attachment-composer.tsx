"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";

export interface UploadedAttachment {
  id: string;
  originalName: string;
  mediaType: string;
  byteSize: number;
}

interface UploadResponse {
  data?: UploadedAttachment;
  error?: { message?: string };
}

export function AttachmentComposer({
  caseId,
  disabled,
  onChange,
  onBusyChange,
}: {
  caseId: string;
  disabled: boolean;
  onChange(attachments: UploadedAttachment[]): void;
  onBusyChange(busy: boolean): void;
}) {
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploading, setUploading] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    if (!files) return;
    const selected = [...files].slice(0, Math.max(0, 3 - attachments.length - uploading.length));
    if (selected.length < files.length) setError("You can attach up to three documents per message.");
    for (const file of selected) {
      setUploading((current) => [...current, file.name]);
      onBusyChange(true);
      setError(undefined);
      try {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch(`/api/cases/${caseId}/documents`, { method: "POST", body: form });
        const body = (await response.json()) as UploadResponse;
        if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Document could not be read.");
        setAttachments((current) => {
          const next = current.some(({ id }) => id === body.data!.id) ? current : [...current, body.data!];
          onChange(next);
          return next;
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Document could not be uploaded.");
      } finally {
        setUploading((current) => {
          const next = current.filter((name) => name !== file.name);
          onBusyChange(next.length > 0);
          return next;
        });
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function remove(id: string) {
    setAttachments((current) => {
      const next = current.filter((attachment) => attachment.id !== id);
      onChange(next);
      return next;
    });
  }

  return (
    <div className="attachment-composer">
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
        multiple
        disabled={disabled || attachments.length + uploading.length >= 3}
        onChange={(event) => void upload(event.target.files)}
        aria-label="Choose documents"
      />
      <button
        type="button"
        className="attachment-button"
        disabled={disabled || attachments.length + uploading.length >= 3}
        onClick={() => inputRef.current?.click()}
      >
        <Paperclip size={13} aria-hidden="true" />
        <span>Attach document</span>
      </button>
      <div className="attachment-chips" aria-live="polite">
        {attachments.map((attachment) => (
          <span className="attachment-chip" key={attachment.id}>
            <FileText size={12} aria-hidden="true" />
            <span>{attachment.originalName}</span>
            <button type="button" onClick={() => remove(attachment.id)} aria-label={`Remove ${attachment.originalName}`}>
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        {uploading.map((name) => (
          <span className="attachment-chip is-loading" key={name}>
            {name} · Extracting…
          </span>
        ))}
      </div>
      {error ? (
        <p className="attachment-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
