import { join } from "node:path";

import PDFDocument from "pdfkit";

import type { LegalReportView } from "@/repositories/contracts";
import type { ReportRenderer } from "@/reports/report-renderer";
import { REPORT_DISCLAIMER } from "@/reports/constants";
import { buildCitationPresentation } from "@/services/citation-service";

const fontDirectory = join(
  process.cwd(),
  "node_modules",
  "@fontsource",
  "noto-sans-devanagari",
  "files",
);
const latinRegular = join(fontDirectory, "noto-sans-devanagari-latin-400-normal.woff");
const latinBold = join(fontDirectory, "noto-sans-devanagari-latin-700-normal.woff");
const devanagariRegular = join(fontDirectory, "noto-sans-devanagari-devanagari-400-normal.woff");
const devanagariBold = join(fontDirectory, "noto-sans-devanagari-devanagari-700-normal.woff");

type TextOptions = PDFKit.Mixins.TextOptions;

function keepHeadingWithContent(document: PDFKit.PDFDocument, minimumHeight = 72) {
  if (document.y + minimumHeight > document.page.height - document.page.margins.bottom) {
    document.addPage();
  }
}

function unicodeRuns(value: string) {
  return value.match(/[\p{Script=Devanagari}\p{M}]+|[^\p{Script=Devanagari}\p{M}]+/gu) ?? [value];
}

function writeUnicodeText(
  document: PDFKit.PDFDocument,
  value: string,
  options: TextOptions = {},
  bold = false,
) {
  const runs = unicodeRuns(value);
  for (const [index, run] of runs.entries()) {
    const isDevanagari = /\p{Script=Devanagari}/u.test(run);
    document.font(
      isDevanagari
        ? bold ? "NotoDevanagariBold" : "NotoDevanagari"
        : bold ? "NotoLatinBold" : "NotoLatin",
    );
    document.text(run, { ...options, continued: index < runs.length - 1 });
  }
}

export class PdfKitReportRenderer implements ReportRenderer {
  async renderPdf(report: LegalReportView): Promise<Uint8Array> {
    const document = new PDFDocument({
      size: "A4",
      margins: { top: 54, right: 54, bottom: 90, left: 54 },
      bufferPages: true,
      info: {
        Title: report.title,
        Author: "NyaayVaad",
        Subject: "AI-assisted legal research report",
      },
    });
    document.registerFont("NotoLatin", latinRegular);
    document.registerFont("NotoLatinBold", latinBold);
    document.registerFont("NotoDevanagari", devanagariRegular);
    document.registerFont("NotoDevanagariBold", devanagariBold);

    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    const finished = new Promise<Uint8Array>((resolve, reject) => {
      document.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
      document.on("error", reject);
    });

    const citations = buildCitationPresentation(report);
    document.fillColor("#16213a").fontSize(20);
    writeUnicodeText(document, report.title, { paragraphGap: 6 }, true);
    document.fillColor("#526071").fontSize(10);
    writeUnicodeText(document, report.caseTitle);
    writeUnicodeText(
      document,
      `Report version ${report.version} | Generated ${report.createdAt.toISOString().slice(0, 10)}`,
      { paragraphGap: 14 },
    );

    for (const section of report.sections) {
      keepHeadingWithContent(document);
      document.fillColor("#1f3a5f").fontSize(14);
      writeUnicodeText(document, section.heading, { paragraphGap: 6 }, true);
      for (const block of section.blocks) {
        const numbers = [...new Set(
          block.claimIds.flatMap((claimId) => citations.citationNumbersByClaim[claimId] ?? []),
        )];
        const marker = numbers.length > 0 ? ` ${numbers.map((number) => `[${number}]`).join(" ")}` : "";
        const prefix = block.kind === "BULLET" ? "• " : "";
        document.fillColor("#202936").fontSize(10.5);
        writeUnicodeText(document, `${prefix}${block.text}${marker}`, {
          lineGap: 2,
          paragraphGap: 8,
          indent: block.kind === "BULLET" ? 10 : 0,
        });
      }
      document.moveDown(0.35);
    }

    if (citations.sources.length > 0) {
      keepHeadingWithContent(document, 90);
      document.fillColor("#1f3a5f").fontSize(14);
      writeUnicodeText(document, "Sources", { paragraphGap: 6 }, true);
      for (const source of citations.sources) {
        // Keep the source label and its URL together across page boundaries.
        document.font("NotoLatin").fontSize(9.5);
        const labelHeight = document.heightOfString(`[${source.number}] ${source.display}`, { width: 487 });
        document.fontSize(8.5);
        const linkHeight = document.heightOfString(source.sourceUrl, { width: 475 });
        keepHeadingWithContent(document, labelHeight + linkHeight + 14);
        document.fillColor("#202936").fontSize(9.5);
        writeUnicodeText(document, `[${source.number}] ${source.display}`, { paragraphGap: 3 });
        document.fillColor("#526071").fontSize(8.5);
        writeUnicodeText(document, source.sourceUrl, { paragraphGap: 7, indent: 12 });
      }
    }

    document.moveDown(0.6);
    document.fillColor("#526071").fontSize(8.5);
    writeUnicodeText(document, REPORT_DISCLAIMER, { lineGap: 1 });

    const range = document.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index += 1) {
      document.switchToPage(index);
      document.fillColor("#7a8491").fontSize(8).font("NotoLatin");
      const bodyBottomMargin = document.page.margins.bottom;
      document.page.margins.bottom = 0;
      document.text(`NyaayVaad | Page ${index + 1} of ${range.count}`, 54, document.page.height - 40, {
        width: 487,
        align: "center",
        lineBreak: false,
      });
      document.page.margins.bottom = bodyBottomMargin;
    }
    document.end();
    return finished;
  }
}
