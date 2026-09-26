import { load } from "cheerio";
import { z } from "zod";

import { AppError } from "@/domain/errors";
import type {
  FetchedLegalDocument,
  LegalSearchProvider,
  LegalSearchResult,
} from "@/legal/interfaces/legal-search-provider";
import { withRetry } from "@/lib/async/retry";

const MAX_RESPONSE_BYTES = 5_000_000;
const providerDocumentIdSchema = z.string().regex(/^\d{1,20}$/);
const optionalText = z.string().trim().min(1).max(10_000).optional();

const searchResponseSchema = z.object({
  docs: z.array(
    z.object({
      tid: z.union([z.string(), z.number()]).transform(String).pipe(providerDocumentIdSchema),
      title: z.string().trim().min(1).max(2_000),
      headline: optionalText,
      docsource: optionalText,
      publishdate: optionalText,
      citation: optionalText,
      caseno: optionalText,
      docsize: z.number().int().nonnegative().optional(),
    }).passthrough(),
  ).default([]),
}).passthrough();

const documentResponseSchema = z.object({
  tid: z.union([z.string(), z.number()]).transform(String).optional(),
  title: optionalText,
  doc: z.string().min(1).max(MAX_RESPONSE_BYTES),
  docsource: optionalText,
  publishdate: optionalText,
  citation: optionalText,
  caseno: optionalText,
  author: z.union([z.string(), z.array(z.string())]).optional(),
  bench: z.union([z.string(), z.array(z.string())]).optional(),
}).passthrough();

class RetryableResponseError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs: number | null,
  ) {
    super(`Retryable provider status ${status}`);
  }
}

export interface IndianKanoonConfig {
  apiToken: string;
  baseUrl: "https://api.indiankanoon.org";
  timeoutMs: number;
  maxRetries: number;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
}

function plainText(value: string | undefined) {
  if (!value) return "";
  return load(value).text().replace(/\s+/g, " ").trim();
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(value.trim());
  if (match) {
    const [, day, month, year] = match;
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function judgesFrom(value: string | string[] | undefined) {
  if (!value) return [];
  return (Array.isArray(value) ? value : value.split(/[,;]/))
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseProviderPayload<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(
      "PROVIDER_FAILURE",
      "Indian Kanoon returned an invalid response.",
      502,
      false,
      { cause: parsed.error },
    );
  }
  return parsed.data;
}

export class IndianKanoonProvider implements LegalSearchProvider {
  readonly name = "indian-kanoon";
  private readonly fetcher: typeof fetch;
  private readonly sleeper: (milliseconds: number) => Promise<void>;

  constructor(private readonly config: IndianKanoonConfig) {
    this.fetcher = config.fetch ?? fetch;
    this.sleeper = config.sleep ?? ((milliseconds) => new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    }));
  }

  async search(input: { query: string; limit: number }): Promise<LegalSearchResult[]> {
    const payload = parseProviderPayload(searchResponseSchema,
      await this.request("/search/", {
        formInput: input.query,
        pagenum: "0",
      }),
    );
    return payload.docs.slice(0, input.limit).map((document) => ({
      providerDocumentId: document.tid,
      title: plainText(document.title),
      snippet: plainText(document.headline),
      court: document.docsource ? plainText(document.docsource) : null,
      decisionDate: parseDate(document.publishdate),
      citation: document.citation ? plainText(document.citation) : null,
      caseNumber: document.caseno ? plainText(document.caseno) : null,
      visibility: "PUBLIC",
      proceedingStatus: "UNKNOWN",
      canonicalUrl: `https://indiankanoon.org/doc/${document.tid}/`,
    }));
  }

  async fetchDocument(providerDocumentId: string): Promise<FetchedLegalDocument> {
    const parsedId = providerDocumentIdSchema.safeParse(providerDocumentId);
    if (!parsedId.success) {
      throw new AppError("INVALID_INPUT", "The provider document ID is invalid.", 400);
    }
    const payload = parseProviderPayload(documentResponseSchema,
      await this.request(`/doc/${parsedId.data}/`),
    );
    const judges = [...new Set([
      ...judgesFrom(payload.author),
      ...judgesFrom(payload.bench),
    ])];
    return {
      providerDocumentId: parsedId.data,
      title: plainText(payload.title) || `Indian Kanoon document ${parsedId.data}`,
      snippet: "",
      court: payload.docsource ? plainText(payload.docsource) : null,
      decisionDate: parseDate(payload.publishdate),
      citation: payload.citation ? plainText(payload.citation) : null,
      caseNumber: payload.caseno ? plainText(payload.caseno) : null,
      visibility: "PUBLIC",
      proceedingStatus: "UNKNOWN",
      canonicalUrl: `https://indiankanoon.org/doc/${parsedId.data}/`,
      rawContent: payload.doc,
      judges,
      statutes: [],
    };
  }

  private async request(path: string, query?: Record<string, string>) {
    try {
      return await withRetry(
        async () => {
          const url = new URL(path, `${this.config.baseUrl}/`);
          for (const [key, value] of Object.entries(query ?? {})) {
            url.searchParams.set(key, value);
          }
          const response = await this.fetcher(url, {
            method: "POST",
            headers: {
              Accept: "application/json",
              Authorization: `Token ${this.config.apiToken}`,
            },
            signal: AbortSignal.timeout(this.config.timeoutMs),
          });
          if (response.status === 429 || response.status >= 500) {
            const retryAfter = Number(response.headers.get("Retry-After"));
            throw new RetryableResponseError(
              response.status,
              Number.isFinite(retryAfter) ? retryAfter * 1_000 : null,
            );
          }
          if (!response.ok) {
            throw new AppError(
              "PROVIDER_FAILURE",
              "Indian Kanoon could not complete the request.",
              502,
              false,
            );
          }
          const text = await response.text();
          if (text.length > MAX_RESPONSE_BYTES) {
            throw new AppError(
              "PROVIDER_FAILURE",
              "Indian Kanoon returned an oversized response.",
              502,
              false,
            );
          }
          try {
            return JSON.parse(text) as unknown;
          } catch (error) {
            throw new AppError(
              "PROVIDER_FAILURE",
              "Indian Kanoon returned an invalid response.",
              502,
              false,
              { cause: error },
            );
          }
        },
        {
          maxRetries: this.config.maxRetries,
          shouldRetry: (error) =>
            error instanceof RetryableResponseError ||
            !(error instanceof AppError),
          delayMs: (attempt, error) =>
            error instanceof RetryableResponseError && error.retryAfterMs !== null
              ? error.retryAfterMs
              : Math.min(250 * 2 ** attempt, 2_000),
          sleep: this.sleeper,
        },
      );
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof RetryableResponseError && error.status === 429) {
        throw new AppError(
          "PROVIDER_RATE_LIMITED",
          "Indian Kanoon is rate limited. Please retry later.",
          429,
          true,
        );
      }
      throw new AppError(
        "PROVIDER_FAILURE",
        "Indian Kanoon is temporarily unavailable.",
        503,
        true,
        { cause: error },
      );
    }
  }
}
