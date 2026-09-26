"use client";

import { useCallback, useState } from "react";

import { CaseProfilePanel } from "@/components/cases/case-profile-panel";
import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList, type ChatMessageView } from "@/components/chat/message-list";
import type { CaseProfileState } from "@/domain/case-profile";
import type { CaseStatusValue } from "@/repositories/contracts";
import { ResearchPanel, type ResearchViewClient } from "@/components/research/research-panel";
import { ReportPanel, type ReportViewClient } from "@/components/reports/report-panel";

interface CaseWorkspaceProps {
  caseId: string;
  initialMessages: ChatMessageView[];
  initialProfile: CaseProfileState;
  initialStatus: CaseStatusValue;
  initialResearch?: ResearchViewClient | null;
  initialReport?: ReportViewClient;
}

interface MessageResponse {
  data?: {
    message: ChatMessageView;
    profile: CaseProfileState;
    status: CaseStatusValue;
    warnings: string[];
  };
  error?: { message?: string };
}

export function CaseWorkspace({
  caseId,
  initialMessages,
  initialProfile,
  initialStatus,
  initialResearch,
  initialReport,
}: CaseWorkspaceProps) {
  const [messages, setMessages] = useState(initialMessages);
  const [profile, setProfile] = useState(initialProfile);
  const [status, setStatus] = useState(initialStatus);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [warning, setWarning] = useState<string>();
  const updateStatus = useCallback((next: CaseStatusValue) => setStatus(next), []);

  async function send() {
    const content = draft.trim();
    if (!content || pending) return;
    setPending(true);
    setError(undefined);
    setWarning(undefined);

    try {
      const response = await fetch(`/api/cases/${caseId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const body = (await response.json()) as MessageResponse;
      if (!response.ok || !body.data) {
        setError(body.error?.message ?? "Message could not be sent. Try again.");
        return;
      }

      const userMessage: ChatMessageView = {
        id: `local-${Date.now()}`,
        role: "USER",
        content,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, userMessage, body.data!.message]);
      setProfile(body.data.profile);
      setStatus(body.data.status);
      setDraft("");
      if (body.data.warnings.length > 0) {
        setWarning("The reply was saved, but part of the case profile could not be refreshed.");
      }
    } catch {
      setError("The service could not be reached. Your saved conversation will be available after refresh.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="workspace-grid">
      <section className="chat-panel" aria-label="Case conversation">
        <MessageList messages={messages} />
        {error ? <p className="inline-error" role="alert">{error}</p> : null}
        {warning ? <p className="inline-warning" role="status">{warning}</p> : null}
        <MessageComposer value={draft} pending={pending} onChange={setDraft} onSubmit={send} />
      </section>
      <div className="workspace-sidebar">
        <CaseProfilePanel profile={profile} status={status} />
        <ResearchPanel
          caseId={caseId}
          caseStatus={status}
          initialResearch={initialResearch}
          onStatusChange={updateStatus}
        />
        <ReportPanel
          caseId={caseId}
          caseStatus={status}
          initialReport={initialReport ?? {
            caseStatus: status,
            job: null,
            latestReport: null,
            versions: [],
          }}
          onStatusChange={updateStatus}
        />
      </div>
    </div>
  );
}
