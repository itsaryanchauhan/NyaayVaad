import { describe, expect, it } from "vitest";

import { IndianKanoonProvider } from "@/legal/providers/indian-kanoon-provider";

function jsonResponse(status: number, body: unknown, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function provider(fetcher: typeof fetch, maxRetries = 2) {
  return new IndianKanoonProvider({
    apiToken: "ik_test",
    baseUrl: "https://api.indiankanoon.org",
    timeoutMs: 1_000,
    maxRetries,
    fetch: fetcher,
    sleep: async () => undefined,
  });
}

describe("IndianKanoonProvider", () => {
  it("normalizes validated search results from the official API", async () => {
    const seen: Array<{ url: string; authorization: string | null }> = [];
    const search = provider(async (input, init) => {
      seen.push({
        url: String(input),
        authorization: new Headers(init?.headers).get("Authorization"),
      });
      return jsonResponse(200, {
        docs: [{
          tid: 12345,
          title: "A v. B",
          headline: "Dismissal without notice",
          docsource: "Delhi High Court",
          publishdate: "15-02-2024",
          citation: "2024 DHC 100",
          docsize: 25000,
        }],
      });
    });

    const results = await search.search({ query: "dismissal Delhi", limit: 5 });

    expect(results).toEqual([{ 
      providerDocumentId: "12345",
      title: "A v. B",
      snippet: "Dismissal without notice",
      court: "Delhi High Court",
      decisionDate: new Date("2024-02-15T00:00:00.000Z"),
      citation: "2024 DHC 100",
      caseNumber: null,
      visibility: "PUBLIC",
      proceedingStatus: "UNKNOWN",
      canonicalUrl: "https://indiankanoon.org/doc/12345/",
    }]);
    expect(seen[0]?.url).toContain("/search/?formInput=dismissal+Delhi");
    expect(seen[0]?.authorization).toBe("Token ik_test");
  });

  it("returns an empty list for a valid empty search response", async () => {
    const search = provider(async () => jsonResponse(200, { docs: [] }));
    await expect(search.search({ query: "no matches", limit: 5 })).resolves.toEqual([]);
  });

  it("retries a 429 response and then succeeds", async () => {
    let calls = 0;
    const search = provider(async () => {
      calls += 1;
      return calls === 1
        ? jsonResponse(429, { error: "slow down" }, { "Retry-After": "0" })
        : jsonResponse(200, { docs: [] });
    });

    await expect(search.search({ query: "labour", limit: 5 })).resolves.toEqual([]);
    expect(calls).toBe(2);
  });

  it("maps repeated network timeouts to a retryable provider failure", async () => {
    let calls = 0;
    const search = provider(async () => {
      calls += 1;
      throw new DOMException("timed out", "TimeoutError");
    }, 1);

    await expect(search.search({ query: "labour", limit: 5 })).rejects.toMatchObject({
      code: "PROVIDER_FAILURE",
      retryable: true,
    });
    expect(calls).toBe(2);
  });

  it("rejects malformed search responses", async () => {
    const search = provider(async () => jsonResponse(200, { docs: [{ title: 42 }] }));
    await expect(search.search({ query: "labour", limit: 5 })).rejects.toMatchObject({
      code: "PROVIDER_FAILURE",
    });
  });

  it("fetches and validates a document without trusting a provider URL", async () => {
    const search = provider(async (input) => {
      expect(String(input)).toBe("https://api.indiankanoon.org/doc/12345/");
      return jsonResponse(200, {
        tid: 12345,
        title: "A v. B",
        doc: "<h1>A v. B</h1><p>1. The appeal is allowed.</p>",
        docsource: "Delhi High Court",
        publishdate: "15-02-2024",
        citation: "2024 DHC 100",
      });
    });

    const document = await search.fetchDocument("12345");

    expect(document.providerDocumentId).toBe("12345");
    expect(document.rawContent).toContain("appeal is allowed");
    expect(document.proceedingStatus).toBe("UNKNOWN");
  });

  it("rejects invalid document ids and failed document fetches", async () => {
    const search = provider(async () => jsonResponse(404, { error: "missing" }), 0);

    await expect(search.fetchDocument("https://evil.test/doc/1")).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(search.fetchDocument("999")).rejects.toMatchObject({
      code: "PROVIDER_FAILURE",
      retryable: false,
    });
  });
});

