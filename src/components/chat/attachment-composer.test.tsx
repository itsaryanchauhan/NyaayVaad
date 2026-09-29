// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AttachmentComposer } from "@/components/chat/attachment-composer";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("AttachmentComposer", () => {
  it("uploads one supported document, shows its chip, and allows removal", async () => {
    const onChange = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: { id: "doc-1", originalName: "lease.txt", mediaType: "text/plain", byteSize: 30 },
    }), { status: 201, headers: { "Content-Type": "application/json" } })));
    render(<AttachmentComposer
      caseId="case-1" disabled={false} resetToken={0}
      onChange={onChange} onBusyChange={() => undefined}
    />);

    const input = screen.getByLabelText("Choose documents");
    fireEvent.change(input, { target: { files: [new File(["Rent fixed for three years."], "lease.txt", { type: "text/plain" })] } });

    expect(await screen.findByText("lease.txt")).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ id: "doc-1" })]);
    fireEvent.click(screen.getByRole("button", { name: "Remove lease.txt" }));
    await waitFor(() => expect(screen.queryByText("lease.txt")).not.toBeInTheDocument());
  });

  it("surfaces safe extraction failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: { message: "No usable text was found. Scanned documents need OCR." },
    }), { status: 400, headers: { "Content-Type": "application/json" } })));
    render(<AttachmentComposer caseId="case-1" disabled={false} resetToken={0} onChange={() => undefined} onBusyChange={() => undefined} />);
    fireEvent.change(screen.getByLabelText("Choose documents"), {
      target: { files: [new File(["scan"], "scan.pdf", { type: "application/pdf" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("No usable text");
  });
});
