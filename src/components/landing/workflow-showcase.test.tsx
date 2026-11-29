// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LegalConstellationCanvas } from "@/components/landing/legal-constellation-canvas";
import { WorkflowShowcase } from "@/components/landing/workflow-showcase";

afterEach(cleanup);

describe("Landing UI components", () => {
  it("switches interactive workflow stages when tabs are clicked", () => {
    render(<WorkflowShowcase />);

    expect(screen.getByRole("tabpanel")).toHaveTextContent("FIELD // CONFIRMED");
    fireEvent.click(screen.getByRole("tab", { name: /Versioned report/i }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("REPORT // v2 · VERIFIED");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("30 days");
  });

  it("supports arrow-key navigation between workflow stages", () => {
    render(<WorkflowShowcase />);

    const intakeTab = screen.getByRole("tab", { name: /Guided intake/i });
    intakeTab.focus();
    fireEvent.keyDown(intakeTab, { key: "ArrowRight" });

    expect(screen.getByRole("tab", { name: /Primary law retrieval/i })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Municipal Council v. Ram Lal");
  });

  it("mounts and unmounts the Three.js canvas cleanly when WebGL is unavailable", () => {
    const { container, unmount } = render(<LegalConstellationCanvas />);
    expect(container.querySelector(".hero-canvas-layer")).toBeInTheDocument();
    unmount();
  });
});
