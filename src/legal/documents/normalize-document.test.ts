import { describe, expect, it } from "vitest";

import {
  normalizeLegalHtml,
  sha256Text,
} from "@/legal/documents/normalize-document";

describe("normalizeLegalHtml", () => {
  it("removes chrome while preserving legal headings and numbered paragraphs", () => {
    const result = normalizeLegalHtml(`
      <html><body>
        <nav>Search</nav><script>steal()</script><div class="advertisement">Advertisement</div>
        <h1>A v. B</h1>
        <p>1. The petitioner challenges the order.</p>
        <h2>Decision</h2>
        <p>12. The appeal is allowed.</p>
      </body></html>
    `);

    expect(result.content).toBe(
      "A v. B\n\n1. The petitioner challenges the order.\n\nDecision\n\n12. The appeal is allowed.",
    );
    expect(result.content).not.toContain("Advertisement");
    expect(result.contentHash).toBe(sha256Text(result.content));
  });

  it("falls back to body text and rejects content with no useful text", () => {
    expect(normalizeLegalHtml("<div>The court issued an order.</div>").content)
      .toBe("The court issued an order.");
    expect(() => normalizeLegalHtml("<script>only()</script>")).toThrow();
  });
});

