// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LegalConstellationCanvas } from "@/components/landing/legal-constellation-canvas";
import { WorkflowShowcase } from "@/components/landing/workflow-showcase";

afterEach(cleanup);

describe("Landing UI components", () => {
  it("switches interactive workflow stages when tabs are clicked", () => {
    render(<WorkflowShowcase />);

    expect(screen.getByRole("tabpanel")).toHaveTextContent("Case workspace · Intake");
    fireEvent.click(screen.getByRole("tab", { name: /Independent claim verification/i }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("LegalReport v1 · Verified");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("REPORT_COMPLETE");
  });

  it("mounts and unmounts the Three.js canvas cleanly when WebGL is unavailable", () => {
    const { container, unmount } = render(<LegalConstellationCanvas />);
    expect(container.querySelector(".hero-canvas-layer")).toBeInTheDocument();
    unmount();
  });
});
