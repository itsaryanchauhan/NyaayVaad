import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, resolve, sep } from "node:path";

import { z } from "zod";

import { AppError } from "@/domain/errors";

export const DEFAULT_CORPUS_FILE_MAX_BYTES = 10 * 1024 * 1024;

const indianKanoonDocumentUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    url.hostname === "indiankanoon.org" &&
    /^\/doc\/[^/]+\/$/.test(url.pathname) &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === ""
  );
}, "Expected a canonical public Indian Kanoon document URL");

const localContentPath = z.string().trim().min(1).refine(
  (value) => !isAbsolute(value) && !/^[a-z][a-z\d+.-]*:/i.test(value),
  "Expected a relative local content path",
);

const corpusDocumentSchema = z
  .object({
    provider: z.literal("INDIAN_KANOON"),
    providerDocumentId: z.string().trim().min(1).max(200),
    canonicalUrl: indianKanoonDocumentUrl,
    title: z.string().trim().min(1).max(500),
    contentFile: localContentPath,
    contentFormat: z.enum(["html", "text"]),
    visibility: z.enum(["PUBLIC", "RESTRICTED", "UNKNOWN"]),
    court: z.string().trim().min(1).max(300).nullable().default(null),
    decisionDate: z.iso.date().nullable().default(null),
    citation: z.string().trim().min(1).max(300).nullable().default(null),
    caseNumber: z.string().trim().min(1).max(300).nullable().default(null),
    proceedingStatus: z.enum(["DECIDED", "ONGOING", "UNKNOWN"]),
    judges: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
    statutes: z.array(z.string().trim().min(1).max(300)).max(100).default([]),
  })
  .strict()
  .superRefine((document, context) => {
    const expectedPath = `/doc/${encodeURIComponent(document.providerDocumentId)}/`;
    if (new URL(document.canonicalUrl).pathname !== expectedPath) {
      context.addIssue({
        code: "custom",
        path: ["canonicalUrl"],
        message: "Canonical URL must identify the provider document id",
      });
    }
  });

export const corpusManifestSchema = z
  .object({
    version: z.literal(1),
    documents: z.array(corpusDocumentSchema).min(1).max(500),
  })
  .strict()
  .superRefine((manifest, context) => {
    const identities = new Set<string>();
    for (const [index, document] of manifest.documents.entries()) {
      const identity = `${document.provider}:${document.providerDocumentId}`;
      if (identities.has(identity)) {
        context.addIssue({
          code: "custom",
          path: ["documents", index, "providerDocumentId"],
          message: "Provider document identities must be unique",
        });
      }
      identities.add(identity);
    }
  });

export type CorpusManifest = z.infer<typeof corpusManifestSchema>;
export type CorpusManifestDocument = CorpusManifest["documents"][number];

export interface LoadedCorpusDocument extends CorpusManifestDocument {
  rawContent: string;
}

function manifestError(cause: unknown) {
  return new AppError(
    "CORPUS_MANIFEST_INVALID",
    "The corpus manifest is invalid.",
    400,
    false,
    { cause },
  );
}

function fileError(cause: unknown) {
  return new AppError(
    "CORPUS_FILE_INVALID",
    "A corpus content file is invalid or inaccessible.",
    400,
    false,
    { cause },
  );
}

export async function loadCorpusManifest(
  manifestPath: string,
  options: { maxFileBytes?: number } = {},
): Promise<{ version: 1; documents: LoadedCorpusDocument[] }> {
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_CORPUS_FILE_MAX_BYTES;
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes < 1) {
    throw fileError(new Error("Invalid maximum corpus file size"));
  }

  let canonicalManifestPath: string;
  let manifest: CorpusManifest;
  try {
    canonicalManifestPath = await realpath(manifestPath);
    manifest = corpusManifestSchema.parse(
      JSON.parse(await readFile(canonicalManifestPath, "utf8")),
    );
  } catch (error) {
    throw manifestError(error);
  }

  const manifestDirectory = await realpath(dirname(canonicalManifestPath));
  const documents: LoadedCorpusDocument[] = [];
  for (const document of manifest.documents) {
    try {
      const candidate = resolve(manifestDirectory, document.contentFile);
      const canonicalContentPath = await realpath(candidate);
      if (
        canonicalContentPath !== manifestDirectory &&
        !canonicalContentPath.startsWith(`${manifestDirectory}${sep}`)
      ) {
        throw new Error("Corpus file escaped its manifest directory");
      }
      const fileStats = await stat(canonicalContentPath);
      if (!fileStats.isFile() || fileStats.size > maxFileBytes) {
        throw new Error("Corpus content file is not a bounded regular file");
      }
      documents.push({
        ...document,
        rawContent: await readFile(canonicalContentPath, "utf8"),
      });
    } catch (error) {
      throw fileError(error);
    }
  }

  return { version: 1, documents };
}
