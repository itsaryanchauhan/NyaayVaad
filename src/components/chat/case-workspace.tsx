"use client";

import { useCallback, useState } from "react";

import { CaseInspector, type InspectorTab } from "@/components/cases/case-inspector";
import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList, type ChatMessageView } from "@/components/chat/message-list";
import { AttachmentComposer, type UploadedAttachment } from "@/components/chat/attachment-composer";
import type { CaseProfileState } from "@/domain/case-profile";
import type { CaseStatusValue } from "@/repositories/contracts";
import type { ResearchViewClient } from "@/components/research/research-panel";
import type { ReportViewClient } from "@/components/reports/report-panel";
import { IntakeReviewCard } from "@/components/chat/intake-review-card";
import { ResearchWorkflowCard } from "@/components/chat/research-workflow-card";
import { ReportWorkflowCard } from "@/components/chat/report-workflow-card";

interface CaseWorkspaceProps {
  caseId: string;
  initialMessages: ChatMessageView[];
  initialProfile: CaseProfileState;
  initialProfileHash?: string;
  initialStatus: CaseStatusValue;
  initialResearch?: ResearchViewClient | null;
  initialReport?: ReportViewClient;
}

interface MessageResponse {
  data?: {
    userMessage: ChatMessageView;
    assistantMessage: ChatMessageView;
    profile: CaseProfileState;
    profileHash: string;
    status: CaseStatusValue;
    warnings: string[];
  };
  error?: { message?: string; retryable?: boolean };
  persistedUserMessage?: ChatMessageView;
}

export function CaseWorkspace({
  caseId,
  initialMessages,
  initialProfile,
  initialProfileHash = "",
  initialStatus,
  initialResearch,
  initialReport,
}: CaseWorkspaceProps) {
  const [messages, setMessages] = useState(initialMessages);
  const [profile, setProfile] = useState(initialProfile);
  const [profileHash, setProfileHash] = useState(initialProfileHash);
  const [status, setStatus] = useState(initialStatus);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [attachmentsBusy, setAttachmentsBusy] = useState(false);
  const [attachmentReset, setAttachmentReset] = useState(0);
  const [error, setError] = useState<string>();
  const [warning, setWarning] = useState<string>();
  const [retryMessageId, setRetryMessageId] = useState<string>();
  const [hasResearchEvidence, setHasResearchEvidence] = useState(
    (initialResearch?.result?.evidenceCount ?? 0) > 0,
  );
  const [researchView, setResearchView] = useState(initialResearch ?? null);
  const [reportView, setReportView] = useState(initialReport ?? {
    caseStatus: initialStatus, job: null, latestReport: null, versions: [],
  });
  const [activeTab, setActiveTab] = useState<InspectorTab>("details");
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [failedSend, setFailedSend] = useState<{
    content: string;
    clientRequestId: string;
  }>();
  const updateStatus = useCallback((next: CaseStatusValue) => setStatus(next), []);

  async function send() {
    const content = draft.trim();
    if (!content || pending) return;
    setPending(true);
    setError(undefined);
    setWarning(undefined);
    setRetryMessageId(undefined);
    const clientRequestId = failedSend?.content === content
      ? failedSend.clientRequestId
      : crypto.randomUUID();
    const optimisticId = `optimistic-${clientRequestId}`;
    const optimisticMessage: ChatMessageView = {
      id: optimisticId,
      role: "USER",
      content,
      createdAt: new Date().toISOString(),
      clientRequestId,
      attachments,
    };
    setMessages((current) => [...current, optimisticMessage]);
    setDraft("");

    try {
      const response = await fetch(`/api/cases/${caseId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, clientRequestId, attachmentIds: attachments.map(({ id }) => id) }),
      });
      const body = (await response.json()) as MessageResponse;
      if (!response.ok || !body.data) {
        setError(body.error?.message ?? "Message could not be sent. Try again.");
        if (body.persistedUserMessage) {
          setMessages((current) => current.map((message) =>
            message.id === optimisticId ? body.persistedUserMessage! : message));
          if (body.error?.retryable) setRetryMessageId(body.persistedUserMessage.id);
          setFailedSend(undefined);
          setAttachments([]);
          setAttachmentReset((current) => current + 1);
        } else {
          setMessages((current) => current.filter((message) => message.id !== optimisticId));
          setDraft(content);
          setFailedSend({ content, clientRequestId });
        }
        return;
      }

      setMessages((current) => {
        const reconciled = current.map((message) =>
          message.id === optimisticId ? body.data!.userMessage : message);
        return reconciled.some(({ id }) => id === body.data!.assistantMessage.id)
          ? reconciled
          : [...reconciled, body.data!.assistantMessage];
      });
      setProfile(body.data.profile);
      setProfileHash(body.data.profileHash);
      setStatus(body.data.status);
      setFailedSend(undefined);
      setAttachments([]);
      setAttachmentReset((current) => current + 1);
      if (body.data.warnings.length > 0) {
        setWarning("The reply was saved, but part of the case profile could not be refreshed.");
      }
    } catch {
      setMessages((current) => current.filter((message) => message.id !== optimisticId));
      setDraft(content);
      setFailedSend({ content, clientRequestId });
      setError("The service could not be reached. Your saved conversation will be available after refresh.");
    } finally {
      setPending(false);
    }
  }

  async function retryResponse() {
    if (!retryMessageId || pending) return;
    setPending(true);
    setError(undefined);
    setWarning(undefined);
    try {
      const response = await fetch(
        `/api/cases/${caseId}/messages/${retryMessageId}/retry`,
        { method: "POST" },
      );
      const body = (await response.json()) as MessageResponse;
      if (!response.ok || !body.data) {
        setError(body.error?.message ?? "The response could not be retried.");
        return;
      }
      setMessages((current) => current.some(({ id }) => id === body.data!.assistantMessage.id)
        ? current
        : [...current, body.data!.assistantMessage]);
      setProfile(body.data.profile);
      setProfileHash(body.data.profileHash);
      setStatus(body.data.status);
      setRetryMessageId(undefined);
      if (body.data.warnings.length > 0) {
        setWarning("The reply was saved, but part of the case profile could not be refreshed.");
      }
    } catch {
      setError("The service could not be reached. Retry the response when the connection returns.");
    } finally {
      setPending(false);
    }
  }

  async function confirmProfile(displayedHash: string) {
    if (confirmationPending) return;
    setConfirmationPending(true); setError(undefined);
    try {
      const response = await fetch(`/api/cases/${caseId}/confirmation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileHash: displayedHash, clientRequestId: crypto.randomUUID() }),
      });
      const body = await response.json() as { data?: { profile: CaseProfileState; message: ChatMessageView; status: CaseStatusValue }; error?: { message?: string } };
      if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Case details could not be confirmed.");
      setProfile(body.data.profile); setStatus(body.data.status);
      setMessages((current) => current.some(({ id }) => id === body.data!.message.id) ? current : [...current, body.data!.message]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Case details could not be confirmed."); }
    finally { setConfirmationPending(false); }
  }

  const workflow = status === "INTAKE" && profile.completenessScore >= 0.8 && profileHash ? (
    <IntakeReviewCard profile={profile} profileHash={profileHash} pending={confirmationPending} onConfirm={(hash) => void confirmProfile(hash)} />
  ) : (
    <>
      <ResearchWorkflowCard
        caseId={caseId} caseStatus={status} initialResearch={researchView}
        onChange={(view) => { setResearchView(view); setHasResearchEvidence((view?.result?.evidenceCount ?? 0) > 0); }}
        onStatusChange={updateStatus} onInspect={() => setActiveTab("research")}
      />
      <ReportWorkflowCard
        caseId={caseId} caseStatus={status} hasEvidence={hasResearchEvidence} initialReport={reportView}
        onChange={setReportView} onStatusChange={updateStatus} onInspect={() => setActiveTab("report")}
      />
    </>
  );

  return (
    <div className="workspace-grid">
      <section className="chat-panel" aria-label="Case conversation">
        <MessageList
          messages={messages}
          intakeReady={status === "READY_FOR_RESEARCH"}
          assistantPending={pending}
          workflow={workflow}
        />
        {error ? <p className="inline-error" role="alert">{error}</p> : null}
        {retryMessageId ? (
          <div className="retry-response">
            <button className="text-button" type="button" onClick={retryResponse} disabled={pending}>
              {pending ? "Retrying…" : "Retry response"}
            </button>
          </div>
        ) : null}
        {warning ? <p className="inline-warning" role="status">{warning}</p> : null}
        <MessageComposer
          value={draft}
          pending={pending}
          blocked={attachmentsBusy}
          onChange={setDraft}
          onSubmit={send}
          attachments={(
            <AttachmentComposer
              caseId={caseId}
              disabled={pending}
              resetToken={attachmentReset}
              onChange={setAttachments}
              onBusyChange={setAttachmentsBusy}
            />
          )}
        />
      </section>
      <div className="workspace-sidebar">
        <CaseInspector
          caseId={caseId} activeTab={activeTab} onTabChange={setActiveTab}
          profile={profile} status={status} research={researchView} report={reportView}
          hasEvidence={hasResearchEvidence}
        />
      </div>
    </div>
  );
}
