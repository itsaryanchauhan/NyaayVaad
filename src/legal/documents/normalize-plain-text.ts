import { AppError } from "@/domain/errors";
import { sha256Text } from "@/legal/documents/normalize-document";

export function normalizeLegalText(raw: string) {
  const content = raw
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph
      .split("\n")
      .map((line) => line.replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").trim())
      .filter(Boolean)
      .join(" "))
    .filter(Boolean)
    .join("\n\n")
    .trim();

  if (!content) {
    throw new AppError("INVALID_INPUT", "The legal document did not contain usable text.", 400);
  }
  return { content, contentHash: sha256Text(content) };
}
