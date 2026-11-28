"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateCaseForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function create(formData: FormData) {
    setPending(true);
    setError(undefined);
    const response = await fetch("/api/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: formData.get("title") }),
    });
    const body = (await response.json().catch(() => null)) as
      | { data?: { id: string }; error?: { message?: string } }
      | null;
    if (!response.ok || !body?.data) {
      setError(body?.error?.message ?? "Unable to create the case. Try again.");
      setPending(false);
      return;
    }
    router.push(`/cases/${body.data.id}`);
  }

  if (!open) {
    return (
      <button className="primary-button" onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden="true" />
        <span>Create a case</span>
      </button>
    );
  }

  return (
    <form action={create} className="new-case-form">
      <label>
        Case title
        <input
          name="title"
          minLength={3}
          maxLength={120}
          placeholder="For example: Employment dispute"
          autoFocus
          required
        />
      </label>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="primary-button" disabled={pending}>
          {pending ? "Creating…" : "Open case"}
        </button>
      </div>
    </form>
  );
}
