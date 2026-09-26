import { AppError } from "@/domain/errors";
import { sha256Text } from "@/legal/documents/normalize-document";

export interface LegalChunkingOptions {
  maxChars: number;
  overlapChars: number;
}

export interface LegalDocumentChunkInput {
  chunkIndex: number;
  content: string;
  contentHash: string;
  charStart: number;
  charEnd: number;
  paragraphStart: number;
  paragraphEnd: number;
  heading: string | null;
}

interface Block {
  text: string;
  charStart: number;
  charEnd: number;
  paragraph: number;
  heading: string | null;
}

function looksLikeHeading(text: string) {
  if (text.length > 120 || /^\d+[.)]\s/.test(text)) return false;
  const words = text.split(/\s+/);
  return (
    words.length <= 8 &&
    (!/[.!?]$/.test(text) || text === text.toLocaleUpperCase())
  );
}

function splitOversizedBlock(block: Block, maxChars: number): Block[] {
  if (block.text.length <= maxChars) return [block];
  const parts: Block[] = [];
  let offset = 0;
  while (offset < block.text.length) {
    const remaining = block.text.slice(offset);
    if (remaining.length <= maxChars) {
      parts.push({
        ...block,
        text: remaining.trim(),
        charStart: block.charStart + offset,
        charEnd: block.charEnd,
      });
      break;
    }
    const window = remaining.slice(0, maxChars + 1);
    const sentenceBoundary = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("? "),
      window.lastIndexOf("! "),
    );
    const wordBoundary = window.lastIndexOf(" ");
    const cut = sentenceBoundary >= Math.floor(maxChars * 0.45)
      ? sentenceBoundary + 1
      : wordBoundary > 0
        ? wordBoundary
        : maxChars;
    const text = remaining.slice(0, cut).trim();
    if (text) {
      const leading = remaining.slice(0, cut).search(/\S/);
      parts.push({
        ...block,
        text,
        charStart: block.charStart + offset + Math.max(leading, 0),
        charEnd: block.charStart + offset + cut,
      });
    }
    offset += cut;
    while (block.text[offset] === " ") offset += 1;
  }
  return parts;
}

function joinedLength(blocks: Block[]) {
  return blocks.reduce((length, block, index) =>
    length + block.text.length + (index === 0 ? 0 : 2), 0);
}

export function chunkLegalDocument(
  normalizedContent: string,
  options: LegalChunkingOptions,
): LegalDocumentChunkInput[] {
  const content = normalizedContent.trim();
  if (!content) {
    throw new AppError("INVALID_INPUT", "The normalized document is empty.", 400);
  }
  if (
    !Number.isInteger(options.maxChars) ||
    options.maxChars < 1 ||
    !Number.isInteger(options.overlapChars) ||
    options.overlapChars < 0 ||
    options.overlapChars >= options.maxChars
  ) {
    throw new AppError("INVALID_INPUT", "The chunking bounds are invalid.", 400);
  }

  const paragraphs = content.split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const blocks: Block[] = [];
  let cursor = 0;
  let heading: string | null = null;
  paragraphs.forEach((paragraph, paragraphIndex) => {
    const charStart = content.indexOf(paragraph, cursor);
    const isHeading = looksLikeHeading(paragraph);
    if (isHeading) heading = paragraph;
    const block: Block = {
      text: paragraph,
      charStart,
      charEnd: charStart + paragraph.length,
      paragraph: paragraphIndex,
      heading,
    };
    blocks.push(...splitOversizedBlock(block, options.maxChars));
    cursor = block.charEnd;
  });

  const chunkBlocks: Block[][] = [];
  let current: Block[] = [];
  for (const block of blocks) {
    if (current.length === 0 || joinedLength([...current, block]) <= options.maxChars) {
      current.push(block);
      continue;
    }
    chunkBlocks.push(current);
    const overlap: Block[] = [];
    for (let index = current.length - 1; index >= 0; index -= 1) {
      const candidate = [current[index]!, ...overlap];
      if (joinedLength(candidate) > options.overlapChars) break;
      overlap.unshift(current[index]!);
    }
    while (overlap.length > 0 && joinedLength([...overlap, block]) > options.maxChars) {
      overlap.shift();
    }
    current = [...overlap, block];
  }
  if (current.length > 0) chunkBlocks.push(current);

  return chunkBlocks.map((group, chunkIndex) => {
    const first = group[0]!;
    const last = group.at(-1)!;
    const chunkContent = group.map(({ text }) => text).join("\n\n");
    return {
      chunkIndex,
      content: chunkContent,
      contentHash: sha256Text(chunkContent),
      charStart: first.charStart,
      charEnd: last.charEnd,
      paragraphStart: first.paragraph,
      paragraphEnd: last.paragraph,
      heading: group.findLast(({ heading: value }) => value !== null)?.heading ?? null,
    };
  });
}

