// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CaseWorkspace } from "@/components/chat/case-workspace";

const profile = {
  issue: null,
  issueConfidence: 0,
  jurisdiction: null,
  jurisdictionConfidence: 0,
  facts: null,
  factsConfidence: 0,
  desiredOutcome: null,
  desiredOutcomeConfidence: 0,
  completenessScore: 0,
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("CaseWorkspace", () => {
  it("restores the persisted conversation after returning from a report with cached empty page props", async () => {
    const saved = [
      { id: "saved-user", role: "USER", content: "My employer withheld wages.", createdAt: "2026-11-28T00:00:00Z" },
      { id: "saved-assistant", role: "ASSISTANT", content: "Your wage dispute details are saved.", createdAt: "2026-11-28T00:00:01Z" },
    ];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: saved })));
    vi.stubGlobal("fetch", fetchMock);
    const firstVisit = render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
    firstVisit.unmount(); // The case page is replaced by the full report.
    render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);

    expect(await screen.findByText("My employer withheld wages.")).toBeInTheDocument();
    expect(screen.getByText("Your wage dispute details are saved.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/cases/case-id/messages", expect.objectContaining({ cache: "no-store" }));
    expect(screen.queryByText("Start with what happened.")).not.toBeInTheDocument();
  });

  it("restores the current profile and intake status instead of cached report completion", async () => {
    const currentProfile = { ...profile, issue: "Wage dispute", jurisdiction: "Delhi", facts: "The bonus is also unpaid.", desiredOutcome: "Recover wages", completenessScore: 0.9 };
    const oldReport = { id: "report-1", caseId: "case-id", caseTitle: "Wages", title: "Old report", version: 1, isCurrent: true,
      createdAt: "2026-11-28T00:00:00Z", caseProfileHash: "old-hash", stale: true, sections: [], claims: [] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify({ data:
      url.endsWith("/messages") ? [{ id: "saved", role: "ASSISTANT", content: "Saved conversation", createdAt: oldReport.createdAt }]
      : url.endsWith("/research") ? null
      : url.endsWith("/report") ? { caseStatus: "INTAKE", job: null, latestReport: oldReport, versions: [] }
      : { status: "INTAKE", profile: currentProfile, profileHash: "current-hash" },
    }))));
    render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialProfileHash="old-hash" initialStatus="REPORT_COMPLETE" />);
    await screen.findAllByText("The bonus is also unpaid.");
    expect(screen.getByRole("button", { name: /Confirm/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Final report" }));
    expect(screen.getByText(/case profile changed after this report/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read report" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate a new version" })).not.toBeInTheDocument();
  });

  it("does not overwrite a successful edit with a snapshot requested before sending", async () => {
    let finishCase!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
      if (options?.method === "POST") return Promise.resolve(new Response(JSON.stringify({ data: {
        userMessage: { id: "new-user", role: "USER", content: "New facts", createdAt: "2026-11-28T00:00:00Z" },
        assistantMessage: { id: "new-reply", role: "ASSISTANT", content: "Facts updated", createdAt: "2026-11-28T00:00:00Z" },
        profile: { ...profile, facts: "Current edited facts" }, profileHash: "new-hash", status: "INTAKE", warnings: [],
      } })));
      if (url === "/api/cases/case-id") return new Promise<Response>((resolveResponse) => { finishCase = resolveResponse; });
      return Promise.resolve(new Response(JSON.stringify({ data: url.endsWith("/messages") ? [] : url.endsWith("/research") ? null : { caseStatus: "REPORT_COMPLETE", job: null, latestReport: null, versions: [] } })));
    }));
    render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="REPORT_COMPLETE" />);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "New facts" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Facts updated");
    await act(async () => finishCase(new Response(JSON.stringify({ data: { status: "REPORT_COMPLETE", profile: { ...profile, facts: "Old facts" }, profileHash: "old-hash" } }))));
    expect(screen.getByText("Current edited facts")).toBeInTheDocument();
    expect(screen.queryByText("Old facts")).not.toBeInTheDocument();
  });

  it("does not lose a new message when an older transcript request finishes after sending", async () => {
    let finishRestore!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn((_url: string, options?: RequestInit) => options?.method === "POST"
      ? Promise.resolve(new Response(JSON.stringify({ data: {
        userMessage: { id: "new-user", role: "USER", content: "A new detail", createdAt: "2026-11-28T00:00:02Z" },
        assistantMessage: { id: "new-reply", role: "ASSISTANT", content: "New detail saved", createdAt: "2026-11-28T00:00:03Z" },
        profile, profileHash: "profile-hash", status: "INTAKE", warnings: [],
      } })))
      : new Promise<Response>((resolveResponse) => { finishRestore = resolveResponse; })));
    render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A new detail" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("New detail saved");
    await act(async () => finishRestore(new Response(JSON.stringify({ data: [
      { id: "old-user", role: "USER", content: "Earlier conversation", createdAt: "2026-11-28T00:00:00Z" },
    ] }))));
    expect(screen.getByText("Earlier conversation")).toBeInTheDocument();
    expect(screen.getAllByText("A new detail")).toHaveLength(1);
    expect(screen.getByText("New detail saved")).toBeInTheDocument();
  });

  it("reopens intake after a report update and keeps the previous report without offering stale regeneration", async () => {
    const report = {
      id: "report-1", caseId: "case-id", caseTitle: "Wage dispute", version: 1, isCurrent: true,
      title: "Wage dispute report", createdAt: "2026-11-28T00:00:00Z", caseProfileHash: "old-hash",
      stale: false, sections: [], claims: [],
    };
    const completedJob = {
      id: "report-job-1", caseId: "case-id", userId: "user-1", status: "COMPLETED" as const,
      attempts: 1, stage: "COMPLETED" as const, errorCategory: null, errorMessage: null, leaseToken: null,
      leaseExpiresAt: null, startedAt: null, completedAt: null,
      createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z",
    };
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options?: RequestInit) => new Response(JSON.stringify({
      data: options?.method !== "POST" ? [] : {
        userMessage: { id: "update", role: "USER", content: "I also have an unpaid bonus.", createdAt: report.createdAt },
        assistantMessage: { id: "reply", role: "ASSISTANT", content: "Let us review the added details.", createdAt: report.createdAt },
        profile: { ...profile, facts: "An unpaid bonus is also disputed." }, profileHash: "new-hash", status: "INTAKE", warnings: [],
      },
    }))));
    render(<CaseWorkspace caseId="case-id" initialMessages={[{ id: "original", role: "ASSISTANT", content: "Original conversation", createdAt: report.createdAt }]}
      initialProfile={profile} initialProfileHash="old-hash" initialStatus="REPORT_COMPLETE"
      initialReport={{ caseStatus: "REPORT_COMPLETE", job: completedJob, latestReport: report, versions: [], corpusStats: null }} />);
    fireEvent.click(screen.getByText("More report options"));
    expect(screen.getByRole("button", { name: "Generate a new version" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Conversation" }));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "I also have an unpaid bonus." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Let us review the added details.");
    expect(screen.getByText("Original conversation")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate a new version" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Final report" }));
    expect(screen.getByRole("link", { name: "Read report" })).toBeInTheDocument();
    expect(screen.getByText(/case profile changed after this report/i)).toBeInTheDocument();
  });

  it("ignores an old research poll that finishes after new facts reopen intake", async () => {
    vi.useFakeTimers();
    const job = { id: "old-research", caseId: "case-id", userId: "user-1", status: "RUNNING" as const,
      attempts: 1, stage: "SEARCH" as const, errorCategory: null, errorMessage: null, leaseToken: null,
      leaseExpiresAt: null, startedAt: null, completedAt: null,
      createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z" };
    let finishPoll!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
      if (url.endsWith("/research")) return new Promise<Response>((resolveResponse) => { finishPoll = resolveResponse; });
      return Promise.resolve(new Response(JSON.stringify({ data: options?.method !== "POST" ? [] : {
        userMessage: { id: "update", role: "USER", content: "An additional fact", createdAt: job.createdAt },
        assistantMessage: { id: "reply", role: "ASSISTANT", content: "Intake reopened", createdAt: job.createdAt },
        profile, profileHash: "new-hash", status: "INTAKE", warnings: [],
      } })));
    }));
    render(<CaseWorkspace caseId="case-id" initialMessages={[{ id: "original", role: "ASSISTANT", content: "Research started", createdAt: job.createdAt }]} initialProfile={profile} initialStatus="RESEARCHING"
      initialResearch={{ job, queries: [], result: null }} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "An additional fact" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send message" })); });
    await act(async () => finishPoll(new Response(JSON.stringify({ data: {
      job: { ...job, status: "COMPLETED", stage: "COMPLETED" }, queries: [], result: null,
    } }))));
    expect(screen.queryByText("Research evidence is ready")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Conversation" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the chosen view when background research completes", async () => {
    vi.useFakeTimers();
    const job = { id: "research-1", caseId: "case-id", userId: "user-1", status: "RUNNING" as const,
      attempts: 1, stage: "SEARCH" as const, errorCategory: null, errorMessage: null, leaseToken: null,
      leaseExpiresAt: null, startedAt: null, completedAt: null,
      createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: { job: { ...job, status: "COMPLETED", stage: "COMPLETED" }, queries: [], result: null },
    }))));
    render(<CaseWorkspace caseId="case-id" initialMessages={[{ id: "a", role: "ASSISTANT", content: "Ready", createdAt: job.createdAt }]}
      initialProfile={profile} initialStatus="RESEARCHING" initialResearch={{ job, queries: [], result: null }} />);
    expect(screen.getByRole("tab", { name: "Conversation" })).toHaveAttribute("aria-selected", "true");
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByRole("tab", { name: "Conversation" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Case details" }));
    expect(screen.getByRole("tab", { name: "Case details" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows a persistent in-chat notice when intake is ready for research", () => {
    render(
      <CaseWorkspace
        caseId="case-id"
        initialMessages={[{
          id: "message-1",
          role: "ASSISTANT",
          content: "Thank you for those details.",
          createdAt: "2026-09-26T00:00:00.000Z",
        }]}
        initialProfile={{ ...profile, completenessScore: 0.9 }}
        initialStatus="READY_FOR_RESEARCH"
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Legal research" }));
    expect(screen.getByRole("button", { name: "Begin research" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Legal research" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the composer outside independently scrollable workspace regions", () => {
    const { container } = render(
      <CaseWorkspace
        caseId="case-id"
        initialMessages={[{
          id: "message-1",
          role: "USER",
          content: "Test message",
          createdAt: "2026-09-26T00:00:00.000Z",
        }]}
        initialProfile={profile}
        initialStatus="INTAKE"
      />,
    );
    const messageList = container.querySelector<HTMLElement>(".message-list");
    const sidebar = container.querySelector<HTMLElement>("#workspace-panel-details");
    const composer = container.querySelector<HTMLElement>(".composer");

    expect(messageList).not.toBeNull();
    expect(sidebar).not.toBeNull();
    expect(composer).not.toBeNull();
    expect(messageList).not.toContainElement(composer);
    expect(sidebar).not.toContainElement(composer);
  });

  it("shows a clear India-local timestamp for each conversation message", () => {
    const { container } = render(
      <CaseWorkspace
        caseId="case-id"
        initialMessages={[{
          id: "message-1",
          role: "USER",
          content: "My employer withheld wages.",
          createdAt: "2026-11-28T00:00:00.000Z",
        }]}
        initialProfile={profile}
        initialStatus="INTAKE"
      />,
    );

    expect(container.querySelector("time.message-time")).toHaveAttribute("dateTime", "2026-11-28T00:00:00.000Z");
    expect(screen.getByText("28 Nov 2026 · 5:30 AM IST")).toBeInTheDocument();
  });

  it("defines desktop inner scrolling and resets the viewport constraint on mobile", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

    expect(css).toMatch(/\.case-page\s*{[^}]*height:\s*calc\(100dvh - 4\.5rem\)[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.workspace-grid\s*{[^}]*flex:\s*1[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.chat-panel\s*{[^}]*min-height:\s*0[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.message-list\s*{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.message-list\s*{[^}]*overscroll-behavior:\s*contain[^}]*scrollbar-gutter:\s*stable/s);
    expect(css).toMatch(/\.inspector-body\s*{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.case-titlebar\s*>\s*div\s*{[^}]*display:\s*flex[^}]*align-items:\s*baseline/s);
    expect(css).toMatch(/\.case-titlebar h1\s*{[^}]*font-size:\s*clamp\(1\.45rem,\s*2vw,\s*2rem\)/s);
    expect(css).toMatch(/@media \(max-width:\s*820px\)[\s\S]*\.workspace-grid\s*{[^}]*height:\s*auto[^}]*overflow:\s*visible/s);
  });

  it("uses a compact two-line message composer", () => {
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    expect(screen.getByLabelText("Message")).toHaveAttribute("rows", "2");
  });

  it("offers starter prompts that fill the composer without sending", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }))));
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    const prompt = screen.getByRole("button", { name: /dismissed from my job without notice/i });
    fireEvent.click(prompt);

    expect(screen.getByLabelText("Message")).toHaveValue("I was dismissed from my job without notice.");
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
  });

  it("keeps progress available in a collapsed disclosure", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }))));
    const { container } = render(<CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />);
    const progress = container.querySelector("details.workspace-progress");
    expect(progress).not.toHaveAttribute("open");
    expect(progress?.querySelector("summary")).toHaveTextContent("Case progress");
  });

  it("prevents duplicate sends while a request is pending", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "I was dismissed yesterday." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(screen.getByText("I was dismissed yesterday.")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Assistant is responding" }))
      .toHaveTextContent("NyaayVaad is reviewing your message");
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Sending…" }));
    expect(fetchMock.mock.calls.filter(([, options]) => (options as RequestInit | undefined)?.method === "POST")).toHaveLength(1);
  });

  it("appends the assistant reply and renders the updated profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: {
              userMessage: {
                id: "user-1",
                role: "USER",
                content: "I was dismissed yesterday.",
                createdAt: "2026-09-20T00:00:00.000Z",
                clientRequestId: "request-1",
              },
              assistantMessage: {
                id: "assistant-1",
                role: "ASSISTANT",
                content: "Which city did this happen in?",
                createdAt: "2026-09-20T00:00:00.000Z",
              },
              profile: {
                ...profile,
                issue: "Wrongful termination",
                issueConfidence: 0.9,
                completenessScore: 0.3,
              },
              status: "INTAKE",
              warnings: [],
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "I was dismissed yesterday." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByText("Which city did this happen in?")).toBeInTheDocument();
    });
    expect(document.querySelector('[data-message-id="user-1"]')).not.toBeNull();
    expect(screen.getAllByText("I was dismissed yesterday.")).toHaveLength(1);
    expect(screen.getByText("Wrongful termination")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Case details" }));
    expect(screen.getByRole("heading", { name: "Initial details captured" })).toBeInTheDocument();
  });

  it("shows the readiness notice when a chat response completes intake", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({
        data: {
          userMessage: {
            id: "user-ready",
            role: "USER",
            content: "I want compensation.",
            createdAt: "2026-09-20T00:00:00.000Z",
          },
          assistantMessage: {
            id: "assistant-ready",
            role: "ASSISTANT",
            content: "Understood.",
            createdAt: "2026-09-20T00:00:01.000Z",
          },
          profile: { ...profile, completenessScore: 0.9 },
          status: "READY_FOR_RESEARCH",
          warnings: [],
        },
      }), { status: 201, headers: { "Content-Type": "application/json" } })),
    );
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "I want compensation." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await screen.findByText("Understood.");
    fireEvent.click(screen.getByRole("tab", { name: "Legal research" }));
    expect(screen.getByRole("button", { name: "Begin research" })).toBeInTheDocument();
  });

  it("retains the authoritative persisted user message and offers assistant retry", async () => {
    const persistedUserMessage = {
      id: "persisted-user-1",
      role: "USER",
      content: "My details",
      createdAt: "2026-09-20T00:00:00.000Z",
      clientRequestId: "request-1",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: { message: "The AI service is busy. Please retry shortly.", retryable: true },
            persistedUserMessage,
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "My details" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("AI service is busy");
    });
    expect(input).toHaveValue("");
    expect(document.querySelector('[data-message-id="persisted-user-1"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Retry response" })).toBeInTheDocument();
  });

  it("retries the assistant only and appends the authoritative reply", async () => {
    const delivery = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { message: "The AI service is busy.", retryable: true },
        persistedUserMessage: {
          id: "persisted-user-1",
          role: "USER",
          content: "My details",
          createdAt: "2026-09-20T00:00:00.000Z",
        },
      }), { status: 429, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          userMessage: {
            id: "persisted-user-1",
            role: "USER",
            content: "My details",
            createdAt: "2026-09-20T00:00:00.000Z",
          },
          assistantMessage: {
            id: "assistant-1",
            role: "ASSISTANT",
            content: "Which city did this happen in?",
            createdAt: "2026-09-20T00:00:01.000Z",
          },
          profile,
          status: "INTAKE",
          warnings: [],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const fetchMock = vi.fn((_url: string, options?: RequestInit) => options?.method === "POST"
      ? delivery() : Promise.resolve(new Response(JSON.stringify({ data: [] }))));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "My details" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByRole("button", { name: "Retry response" });

    fireEvent.click(screen.getByRole("button", { name: "Retry response" }));

    await screen.findByText("Which city did this happen in?");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/cases/case-id/messages/persisted-user-1/retry",
      expect.objectContaining({ method: "POST" }),
    );
    expect(screen.queryByRole("button", { name: "Retry response" })).not.toBeInTheDocument();
    expect(screen.getAllByText("My details")).toHaveLength(1);
  });

  it("restores the draft after a transport failure with no authoritative response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network down"); }));
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );
    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "My details" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not be reached"));
    expect(input).toHaveValue("My details");
    expect(screen.queryByRole("button", { name: "Retry response" })).not.toBeInTheDocument();
  });
});
