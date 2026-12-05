"use client";

import { CaseProgress } from "@/components/cases/case-progress";
import { statusLabels } from "@/components/cases/case-list";

import { MessageSquareText } from "lucide-react";

import { isReadyForReview } from "@/domain/intake-readiness";

import { useCallback, useEffect, useRef, useState } from "react";

import { CaseProfilePanel } from "@/components/cases/case-profile-panel";
import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList, type ChatMessageView } from "@/components/chat/message-list";
import { AttachmentComposer, type UploadedAttachment } from "@/components/chat/attachment-composer";
import type { CaseProfileState } from "@/domain/case-profile";
import type { CaseStatusValue } from "@/repositories/contracts";
import { ResearchPanel, type ResearchViewClient } from "@/components/research/research-panel";
import { ReportPanel, type ReportViewClient } from "@/components/reports/report-panel";
import { IntakeReviewCard } from "@/components/chat/intake-review-card";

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

const STARTER_PROMPTS = [
  "I was dismissed from my job without notice.",
  "My employer has not paid my salary.",
  "My landlord kept my security deposit.",
  "A product I bought turned out to be defective.",
];

type WorkspaceTab = "conversation" | "details" | "research" | "report";
const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "conversation", label: "Conversation" },
  { id: "details", label: "Case details" },
  { id: "research", label: "Legal research" },
  { id: "report", label: "Final report" },
];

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
  const [reportView, setReportView] = useState<ReportViewClient>(initialReport ?? {
    caseStatus: initialStatus, job: null, latestReport: null, versions: [], corpusStats: null,
  });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialStatus === "REPORT_COMPLETE" && initialReport?.latestReport ? "report" : "conversation",
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  function moveTab(index: number, key: string) {
    const next = key === "Home" ? 0 : key === "End" ? WORKSPACE_TABS.length - 1
      : key === "ArrowRight" ? (index + 1) % WORKSPACE_TABS.length
      : key === "ArrowLeft" ? (index - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length : index;
    if (!["Home", "End", "ArrowRight", "ArrowLeft"].includes(key)) return;
    setActiveTab(WORKSPACE_TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [workflowRevision, setWorkflowRevision] = useState(0);
  const [failedSend, setFailedSend] = useState<{
    content: string;
    clientRequestId: string;
  }>();
  const mutationVersion = useRef(0);
  const actionPending = useRef(false);
  const previousStatus = useRef(initialStatus);
  const activateTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    tabRefs.current[WORKSPACE_TABS.findIndex(item => item.id === tab)]?.focus();
  }, []);
  const updateStatus = useCallback((next: CaseStatusValue) => {
    mutationVersion.current += 1;
    previousStatus.current = next;
    setStatus(next);
  }, []);
  const updateResearch = useCallback((view: ResearchViewClient | null) => {
    mutationVersion.current += 1;
    setResearchView(view);
    setHasResearchEvidence((view?.result?.evidenceCount ?? 0) > 0);
  }, []);

  const updateReport = useCallback((view: ReportViewClient) => {
    mutationVersion.current += 1;
    setReportView(view);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let latestRestore = 0;
    async function restoreCase() {
      if (actionPending.current) return;
      const version = mutationVersion.current;
      const requestId = ++latestRestore;
      try {
        const read = async (suffix: string) => {
          const response = await fetch(`/api/cases/${caseId}${suffix}`, { cache: "no-store", signal: controller.signal });
          const body = await response.json() as { data?: unknown };
          if (!response.ok) throw new Error("The case could not be restored.");
          return body.data;
        };
        const [caseData, researchData, reportData] = await Promise.all([read(""), read("/research"), read("/report")]);
        if (controller.signal.aborted || actionPending.current || mutationVersion.current !== version || requestId !== latestRestore) return;
        const saved = caseData as { profile?: CaseProfileState; profileHash?: string; status?: CaseStatusValue } | undefined;
        const savedReport = reportData as ReportViewClient | undefined;
        if (!saved?.profile || !saved.profileHash || !saved.status || !savedReport || !Array.isArray(savedReport.versions)) return;
        setProfile(saved.profile);
        setProfileHash(saved.profileHash);
        setStatus(saved.status);
        previousStatus.current = saved.status;
        const research = researchData as ResearchViewClient | null;
        setResearchView(research);
        setHasResearchEvidence((research?.result?.evidenceCount ?? 0) > 0);
        setReportView(savedReport);
        setWorkflowRevision((current) => current + 1);
        if (saved.status === "INTAKE") setActiveTab("conversation");
      } catch {
        // Keep the last usable workspace when a restore request is interrupted.
      }
    }
    void restoreCase();
    window.addEventListener("pageshow", restoreCase);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restoreCase);
    };
  }, [caseId]);

  useEffect(() => {
    const controller = new AbortController();
    async function restoreConversation() {
      try {
        // A client navigation can reuse the original RSC payload, including an
        // empty transcript from before intake. The database remains authoritative.
        const response = await fetch(`/api/cases/${caseId}/messages`, {
          cache: "no-store", signal: controller.signal,
        });
        const body = await response.json() as { data?: ChatMessageView[] };
        if (!response.ok || !Array.isArray(body.data) || controller.signal.aborted) return;
        const saved = body.data;
        setMessages((current) => {
          const savedIds = new Set(saved.map(({ id }) => id));
          const savedRequests = new Set(saved.map(({ clientRequestId }) => clientRequestId).filter(Boolean));
          // Keep messages sent while this request was in flight; never replace a
          // new reply with an older read, or duplicate an optimistic user message.
          return [...saved, ...current.filter((message) => !savedIds.has(message.id) &&
            !(message.id.startsWith("optimistic-") && message.clientRequestId && savedRequests.has(message.clientRequestId)))]
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        });
      } catch {
        // Keep the already displayed transcript when the connection is unavailable.
      }
    }
    void restoreConversation();
    window.addEventListener("pageshow", restoreConversation);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restoreConversation);
    };
  }, [caseId]);

  function applyIntakeResponse(data: NonNullable<MessageResponse["data"]>) {
    if (data.status === "INTAKE" && status !== "INTAKE") {
      // A material case update starts a new intake. Keep report history available,
      // but stop old job cards/pollers from restoring the previous completion state.
      setResearchView(null);
      setHasResearchEvidence(false);
      setReportView((current) => ({
        ...current, caseStatus: "INTAKE", job: null,
        latestReport: current.latestReport ? { ...current.latestReport, stale: true } : null,
        corpusStats: current.corpusStats,
      }));
      setWorkflowRevision((current) => current + 1);
      setActiveTab("conversation");
    }
    setProfile(data.profile);
    setProfileHash(data.profileHash);
    updateStatus(data.status);
  }

  async function send() {
    const content = draft.trim();
    if (!content || pending || attachmentsBusy) return;
    mutationVersion.current += 1;
    actionPending.current = true;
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
      applyIntakeResponse(body.data);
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
      actionPending.current = false;
      setPending(false);
    }
  }

  async function retryResponse() {
    if (!retryMessageId || pending) return;
    mutationVersion.current += 1;
    actionPending.current = true;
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
      applyIntakeResponse(body.data);
      setRetryMessageId(undefined);
      if (body.data.warnings.length > 0) {
        setWarning("The reply was saved, but part of the case profile could not be refreshed.");
      }
    } catch {
      setError("The service could not be reached. Retry the response when the connection returns.");
    } finally {
      actionPending.current = false;
      setPending(false);
    }
  }

  async function confirmProfile(displayedHash: string) {
    if (confirmationPending) return;
    mutationVersion.current += 1;
    actionPending.current = true;
    setConfirmationPending(true); setError(undefined);
    try {
      const response = await fetch(`/api/cases/${caseId}/confirmation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileHash: displayedHash, clientRequestId: crypto.randomUUID() }),
      });
      const body = await response.json() as { data?: { profile: CaseProfileState; message: ChatMessageView; status: CaseStatusValue }; error?: { message?: string } };
      if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Case details could not be confirmed.");
      setProfile(body.data.profile); setStatus(body.data.status); activateTab("research");
      setMessages((current) => current.some(({ id }) => id === body.data!.message.id) ? current : [...current, body.data!.message]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Case details could not be confirmed."); }
    finally { actionPending.current = false; setConfirmationPending(false); }
  }

  const workflow = status === "INTAKE" && isReadyForReview(profile) && profileHash ? (
    <IntakeReviewCard profile={profile} profileHash={profileHash} pending={confirmationPending} onConfirm={(hash) => void confirmProfile(hash)} />
  ) : null;

  return (
    <div className="case-workspace">
      <div className="workspace-navigation" role="tablist" aria-label="Case workspace">
        {WORKSPACE_TABS.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" id={`workspace-tab-${tab.id}`}
            aria-controls={`workspace-panel-${tab.id}`} aria-selected={activeTab === tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
            ref={node => { tabRefs.current[index] = node; }}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={event => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) event.preventDefault();
              moveTab(index, event.key);
            }}>{tab.label}</button>
        ))}
      </div>
      <details className="workspace-progress">
        <summary>Case progress <span>{statusLabels[status]}</span></summary>
        <CaseProgress status={status} readyForReview={isReadyForReview(profile)} />
      </details>
      <section className="chat-panel workspace-pane" role="tabpanel" tabIndex={0} id="workspace-panel-conversation"
        aria-labelledby="workspace-tab-conversation" hidden={activeTab !== "conversation"}>
        <div className="chat-toolbar">
          <div className="chat-toolbar-title">
            <span className="chat-toolbar-icon" aria-hidden="true">
              <MessageSquareText size={15} />
            </span>
            <span>
              <span className="chat-toolbar-kicker">Your case</span>
              <strong>Conversation</strong>
            </span>
          </div>
          <div className="chat-toolbar-state" role="status" aria-label={`Case status: ${statusLabels[status]}`}>
            <span className="chat-state-light" data-state={status} aria-hidden="true" />
            <span>{statusLabels[status]}</span>
          </div>
        </div>
        <MessageList
          messages={messages}
          intakeReady={status === "READY_FOR_RESEARCH"}
          assistantPending={pending}
          workflow={workflow}
          starterPrompts={status === "INTAKE" ? STARTER_PROMPTS : undefined}
          onStarterPrompt={(prompt) => {
            setDraft(prompt);
            window.requestAnimationFrame(() => {
              document.getElementById("case-message")?.focus();
            });
          }}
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
              key={attachmentReset}
              caseId={caseId}
              disabled={pending}
              onChange={setAttachments}
              onBusyChange={setAttachmentsBusy}
            />
          )}
        />
      </section>
      <section className="workspace-pane workspace-content" role="tabpanel" tabIndex={0} id="workspace-panel-details"
        aria-labelledby="workspace-tab-details" hidden={activeTab !== "details"}>
        <CaseProfilePanel profile={profile} status={status} />
        <button className="secondary-button" type="button" onClick={() => activateTab("conversation")}>Update details in conversation</button>
      </section>
      <section className="workspace-pane workspace-content" role="tabpanel" tabIndex={0} id="workspace-panel-research"
        aria-labelledby="workspace-tab-research" hidden={activeTab !== "research"}>
        <ResearchPanel key={`research-${workflowRevision}`} caseId={caseId} caseStatus={status}
          initialResearch={researchView} onChange={updateResearch} onStatusChange={updateStatus} />
        {hasResearchEvidence ? <button className="primary-button" type="button" onClick={() => activateTab("report")}>Continue to report</button> : null}
      </section>
      <section className="workspace-pane workspace-content" role="tabpanel" tabIndex={0} id="workspace-panel-report"
        aria-labelledby="workspace-tab-report" hidden={activeTab !== "report"}>
        <ReportPanel key={`report-${workflowRevision}`} caseId={caseId} caseStatus={status}
          hasResearchEvidence={hasResearchEvidence} initialReport={reportView}
          onChange={updateReport} onStatusChange={updateStatus} />
      </section>
    </div>
  );
}
