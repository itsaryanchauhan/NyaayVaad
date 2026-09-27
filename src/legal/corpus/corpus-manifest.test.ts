import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadCorpusManifest } from "@/legal/corpus/corpus-manifest";

const roots: string[] = [];

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), "nyaayvaad-corpus-"));
  roots.push(directory);
  return directory;
}

function validDocument(overrides: Record<string, unknown> = {}) {
  return {
    provider: "INDIAN_KANOON",
    providerDocumentId: "12345",
    canonicalUrl: "https://indiankanoon.org/doc/12345/",
    title: "A v. B",
    contentFile: "documents/12345.html",
    contentFormat: "html",
    visibility: "PUBLIC",
    court: "Supreme Court of India",
    decisionDate: "2020-01-02",
    citation: null,
    caseNumber: null,
    proceedingStatus: "UNKNOWN",
    ...overrides,
  };
}

async function writeManifest(
  directory: string,
  documents: Record<string, unknown>[],
  version: number = 1,
) {
  const manifestPath = join(directory, "manifest.json");
  await writeFile(manifestPath, JSON.stringify({ version, documents }), "utf8");
  return manifestPath;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((directory) => rm(directory, { recursive: true })));
});

describe("loadCorpusManifest", () => {
  it("loads strictly validated HTML and text documents", async () => {
    const directory = await temporaryDirectory();
    await mkdir(join(directory, "documents"));
    await writeFile(join(directory, "documents/12345.html"), "<p>Judgment</p>");
    await writeFile(join(directory, "documents/12346.txt"), "Second judgment");
    const manifestPath = await writeManifest(directory, [
      validDocument(),
      validDocument({
        providerDocumentId: "12346",
        canonicalUrl: "https://indiankanoon.org/doc/12346/",
        contentFile: "documents/12346.txt",
        contentFormat: "text",
        decisionDate: null,
      }),
    ]);

    await expect(loadCorpusManifest(manifestPath)).resolves.toEqual({
      version: 1,
      documents: [
        expect.objectContaining({ providerDocumentId: "12345", rawContent: "<p>Judgment</p>" }),
        expect.objectContaining({ providerDocumentId: "12346", rawContent: "Second judgment" }),
      ],
    });
  });

  it.each([
    ["unknown version", [validDocument()], 2],
    ["untrusted canonical URL", [validDocument({ canonicalUrl: "https://example.com/doc/12345/" })], 1],
    ["canonical URL for a different provider document", [validDocument({ canonicalUrl: "https://indiankanoon.org/doc/99999/" })], 1],
    ["remote content path", [validDocument({ contentFile: "https://example.com/judgment.html" })], 1],
    ["invalid visibility", [validDocument({ visibility: "MAYBE" })], 1],
    ["invalid date", [validDocument({ decisionDate: "2020-99-99" })], 1],
    ["extra properties", [{ ...validDocument(), injected: true }], 1],
  ])("rejects %s", async (_label, documents, version) => {
    const directory = await temporaryDirectory();
    const manifestPath = await writeManifest(directory, documents as Record<string, unknown>[], version as number);

    await expect(loadCorpusManifest(manifestPath)).rejects.toMatchObject({
      code: "CORPUS_MANIFEST_INVALID",
    });
  });

  it("rejects duplicate provider document identities", async () => {
    const directory = await temporaryDirectory();
    const manifestPath = await writeManifest(directory, [validDocument(), validDocument()]);

    await expect(loadCorpusManifest(manifestPath)).rejects.toMatchObject({
      code: "CORPUS_MANIFEST_INVALID",
    });
  });

  it("rejects a path traversal outside the manifest directory", async () => {
    const root = await temporaryDirectory();
    const directory = join(root, "manifest");
    await mkdir(directory);
    await writeFile(join(root, "outside.html"), "<p>Private</p>");
    const manifestPath = await writeManifest(directory, [
      validDocument({ contentFile: "../outside.html" }),
    ]);

    await expect(loadCorpusManifest(manifestPath)).rejects.toMatchObject({
      code: "CORPUS_FILE_INVALID",
    });
  });

  it("rejects a symlink that escapes the manifest directory", async () => {
    const root = await temporaryDirectory();
    const directory = join(root, "manifest");
    await mkdir(directory);
    await writeFile(join(root, "outside.html"), "<p>Private</p>");
    await symlink(join(root, "outside.html"), join(directory, "linked.html"));
    const manifestPath = await writeManifest(directory, [
      validDocument({ contentFile: "linked.html" }),
    ]);

    await expect(loadCorpusManifest(manifestPath)).rejects.toMatchObject({
      code: "CORPUS_FILE_INVALID",
    });
  });

  it("rejects content larger than the configured byte limit before reading it", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "large.txt"), "123456");
    const manifestPath = await writeManifest(directory, [
      validDocument({ contentFile: "large.txt", contentFormat: "text" }),
    ]);

    await expect(loadCorpusManifest(manifestPath, { maxFileBytes: 5 })).rejects.toMatchObject({
      code: "CORPUS_FILE_INVALID",
    });
  });
});
