import { createHash } from "node:crypto";

import { load } from "cheerio";

import { AppError } from "@/domain/errors";

export function sha256Text(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function normalizeWhitespace(value: string) {
  return value.replace(/\u00a0/g, " ").replace(/[ \t\r\f\v]+/g, " ").trim();
}

export function normalizeLegalHtml(rawHtml: string) {
  const $ = load(rawHtml);
  $(
    "script, style, noscript, svg, form, nav, header, footer, iframe, " +
      ".advertisement, .ad_doc, [class*='advert'], [id*='advert']",
  ).remove();

  const blocks: string[] = [];
  $("h1, h2, h3, h4, h5, h6, p, li, blockquote").each((_index, element) => {
    if ($(element).parents("p, li, blockquote").length > 0) return;
    const text = normalizeWhitespace($(element).text());
    if (text) blocks.push(text);
  });

  const fallback = normalizeWhitespace($("body").text());
  const content = (blocks.length > 0 ? blocks.join("\n\n") : fallback).trim();
  if (!content) {
    throw new AppError(
      "PROVIDER_FAILURE",
      "The legal document did not contain usable text.",
      502,
      false,
    );
  }
  return { content, contentHash: sha256Text(content) };
}

