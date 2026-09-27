// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  vi.unstubAllGlobals();
});

describe("CaseWorkspace", () => {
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
    const sidebar = container.querySelector<HTMLElement>(".workspace-sidebar");
    const composer = container.querySelector<HTMLElement>(".composer");

    expect(messageList).not.toBeNull();
    expect(sidebar).not.toBeNull();
    expect(composer).not.toBeNull();
    expect(messageList).not.toContainElement(composer);
    expect(sidebar).not.toContainElement(composer);
  });

  it("defines desktop inner scrolling and resets the viewport constraint on mobile", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

    expect(css).toMatch(/\.workspace-grid\s*{[^}]*height:\s*calc\(100dvh - 13rem\)[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.chat-panel\s*{[^}]*min-height:\s*0[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.message-list\s*{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.workspace-sidebar\s*{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/@media \(max-width:\s*820px\)[\s\S]*\.workspace-grid\s*{[^}]*height:\s*auto[^}]*overflow:\s*visible/s);
  });

  it("prevents duplicate sends while a request is pending", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(
      <CaseWorkspace caseId="case-id" initialMessages={[]} initialProfile={profile} initialStatus="INTAKE" />,
    );

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "I was dismissed yesterday." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
  });

  it("appends the assistant reply and renders the updated profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: {
              message: {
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
    expect(screen.getByText("Wrongful termination")).toBeInTheDocument();
    expect(screen.getByText("30% complete")).toBeInTheDocument();
  });

  it("shows a safe API error and keeps the draft available for retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ error: { message: "The AI service is busy. Please retry shortly." } }),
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
    expect(input).toHaveValue("My details");
  });
});
