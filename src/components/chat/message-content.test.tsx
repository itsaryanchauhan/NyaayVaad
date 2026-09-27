// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MessageContent } from "@/components/chat/message-content";

afterEach(cleanup);

describe("MessageContent", () => {
  it("renders common Markdown and GFM tables as structured content", () => {
    render(
      <MessageContent
        content={[
          "**Important**",
          "",
          "- first item",
          "- second item",
          "",
          "1. first step",
          "2. second step",
          "",
          "```ts",
          "const ready = true;",
          "```",
          "",
          "| Issue | Status |",
          "| --- | --- |",
          "| Notice | Missing |",
        ].join("\n")}
      />,
    );

    expect(screen.getByText("Important").tagName).toBe("STRONG");
    expect(screen.getByText("first item").closest("ul")).not.toBeNull();
    expect(screen.getByText("first step").closest("ol")).not.toBeNull();
    expect(screen.getByText("const ready = true;").closest("code")).not.toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("table").parentElement).toHaveClass("message-table-scroll");
  });

  it("opens safe HTTP links externally and renders unsafe schemes as plain text", () => {
    const { container } = render(
      <MessageContent
        content={'[Official source](https://indiankanoon.org/doc/123/) [unsafe](javascript:alert(1))\n\n<script>alert("xss")</script>'}
      />,
    );

    expect(screen.getByRole("link", { name: "Official source" })).toHaveAttribute(
      "href",
      "https://indiankanoon.org/doc/123/",
    );
    expect(screen.getByRole("link", { name: "Official source" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(screen.getByRole("link", { name: "Official source" })).toHaveAttribute(
      "rel",
      "noreferrer",
    );
    expect(screen.queryByRole("link", { name: "unsafe" })).not.toBeInTheDocument();
    expect(screen.getByText("unsafe")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});
