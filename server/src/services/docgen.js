import PDFDocument from "pdfkit";
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import PptxGenJS from "pptxgenjs";
import { createRequire } from "node:module";
import { ApiError } from "../util/errors.js";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");

const isSpecial = (line) =>
  /^(#{1,6}\s|```|\s*[-*+]\s|\s*\d+[.)]\s|\||>|\$\$)/.test(line);

export function parseMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      i += 1;
      const buf = [];
      while (i < lines.length && !/^```/.test(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ type: "code", lang, text: buf.join("\n") });
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const match = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
        items.push({ level: Math.min(2, Math.floor(match[1].length / 2)), text: match[2].trim() });
        i += 1;
      }
      blocks.push({ type: "list", ordered: false, items });
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const match = lines[i].match(/^(\s*)\d+[.)]\s+(.*)$/);
        items.push({ level: Math.min(2, Math.floor(match[1].length / 2)), text: match[2].trim() });
        i += 1;
      }
      blocks.push({ type: "list", ordered: true, items });
      continue;
    }

    if (/^\|.*\|$/.test(line) && /^\|[\s:|-]+\|$/.test(lines[i + 1] || "")) {
      const split = (row) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => cell.trim());
      const headers = split(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i])) {
        rows.push(split(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (/^\$\$/.test(line.trim())) {
      const buf = [line.trim().replace(/^\$\$/, "")];
      const closed = /\$\$$/.test(line.trim()) && line.trim().length > 4;
      i += 1;
      if (!closed) {
        while (i < lines.length) {
          const current = lines[i];
          if (/\$\$\s*$/.test(current)) {
            buf.push(current.replace(/\$\$\s*$/, ""));
            i += 1;
            break;
          }
          buf.push(current);
          i += 1;
        }
      }
      blocks.push({ type: "equation", text: buf.join(" ").trim() });
      continue;
    }

    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", text: buf.join(" ") });
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push({ type: "divider" });
      i += 1;
      continue;
    }

    const buf = [];
    while (i < lines.length && lines[i].trim() && !isSpecial(lines[i])) {
      buf.push(lines[i].trim());
      i += 1;
    }
    if (!buf.length) {
      i += 1;
      continue;
    }
    blocks.push({ type: "paragraph", text: buf.join(" ") });
  }

  return blocks;
}

export function plainText(text) {
  return String(text || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

function inlineRuns(text) {
  const runs = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let match;
  const source = String(text || "");
  while ((match = pattern.exec(source))) {
    if (match.index > last) runs.push({ text: plainText(source.slice(last, match.index)) });
    const token = match[0];
    if (token.startsWith("**")) runs.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith("`")) runs.push({ text: token.slice(1, -1), code: true });
    else runs.push({ text: token.slice(1, -1), italic: true });
    last = pattern.lastIndex;
  }
  if (last < source.length) runs.push({ text: plainText(source.slice(last)) });
  return runs.length ? runs : [{ text: "" }];
}

async function buildPdf(title, blocks) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 64, bottom: 64, left: 56, right: 56 },
    bufferPages: true,
    info: { Title: title, Author: "AND AI" },
  });
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const width = doc.page.width - 112;
  const bottom = doc.page.height - 80;

  doc.rect(0, 0, doc.page.width, 6).fill("#4f46e5");
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(26).text(title, { width });
  doc
    .moveDown(0.25)
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#64748b")
    .text(`Generated by AND AI · ${new Date().toLocaleString()}`)
    .moveDown(1.2);

  const ensure = (height) => {
    if (doc.y + height > bottom) doc.addPage();
  };

  for (const block of blocks) {
    if (block.type === "heading") {
      const size = block.level === 1 ? 19 : block.level === 2 ? 15 : 12.5;
      ensure(size + 30);
      doc.moveDown(block.level === 1 ? 0.9 : 0.5);
      doc.font("Helvetica-Bold").fontSize(size).fillColor(block.level === 1 ? "#111827" : "#312e81").text(plainText(block.text), { width });
      doc.moveDown(0.4);
    } else if (block.type === "paragraph") {
      doc.font("Helvetica").fontSize(11).fillColor("#1f2937").text(plainText(block.text), { width, lineGap: 4, align: "justify" });
      doc.moveDown(0.55);
    } else if (block.type === "list") {
      for (let index = 0; index < block.items.length; index += 1) {
        const item = block.items[index];
        const indent = 14 + item.level * 16;
        const marker = block.ordered ? `${index + 1}.` : "•";
        doc.font("Helvetica").fontSize(11).fillColor("#1f2937");
        const height = doc.heightOfString(plainText(item.text), { width: width - indent - 12 });
        ensure(height + 6);
        const y = doc.y;
        doc.text(marker, 56 + indent, y, { width: 12, lineBreak: false });
        doc.text(plainText(item.text), 56 + indent + 12, y, { width: width - indent - 12, lineGap: 3 });
        doc.moveDown(0.2);
      }
      doc.moveDown(0.35);
    } else if (block.type === "code") {
      const text = block.text || "";
      doc.font("Courier").fontSize(8.5);
      const height = doc.heightOfString(text, { width: width - 24 });
      ensure(height + 26);
      const y = doc.y;
      doc.save().roundedRect(56, y, width, height + 20, 6).fill("#f1f5f9").restore();
      doc.fillColor("#0f172a").font("Courier").fontSize(8.5).text(text, 68, y + 10, { width: width - 24 });
      doc.y = y + height + 26;
      doc.moveDown(0.3);
    } else if (block.type === "equation") {
      ensure(40);
      doc.font("Times-Italic").fontSize(12.5).fillColor("#3730a3").text(plainText(block.text), { width, align: "center" });
      doc.moveDown(0.6);
    } else if (block.type === "quote") {
      ensure(30);
      const y = doc.y;
      const text = plainText(block.text);
      doc.font("Helvetica-Oblique").fontSize(10.5);
      const height = doc.heightOfString(text, { width: width - 24 });
      doc.rect(56, y, 3, height + 4).fill("#c7d2fe");
      doc.fillColor("#475569").text(text, 70, y + 2, { width: width - 30, lineGap: 3 });
      doc.y = y + height + 12;
    } else if (block.type === "table") {
      const columns = Math.max(1, block.headers.length);
      const colWidth = width / columns;
      const drawRow = (cells, header = false) => {
        doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(9.5);
        const heights = cells.map((cell) => doc.heightOfString(plainText(cell), { width: colWidth - 12 }));
        const rowHeight = Math.max(20, Math.max(...heights) + 10);
        ensure(rowHeight);
        const y = doc.y;
        if (header) doc.save().rect(56, y, width, rowHeight).fill("#eef2ff").restore();
        cells.forEach((cell, index) => {
          doc
            .fillColor(header ? "#312e81" : "#1f2937")
            .font(header ? "Helvetica-Bold" : "Helvetica")
            .fontSize(9.5)
            .text(plainText(cell), 56 + index * colWidth + 6, y + 5, { width: colWidth - 12, lineBreak: true });
        });
        doc.save().lineWidth(0.5).strokeColor("#cbd5e1").rect(56, y, width, rowHeight).stroke().restore();
        doc.y = y + rowHeight;
      };
      drawRow(block.headers, true);
      block.rows.forEach((row) => drawRow(block.headers.map((_, index) => row[index] || "")));
      doc.moveDown(0.6);
    } else if (block.type === "divider") {
      ensure(18);
      doc.save().lineWidth(0.8).strokeColor("#e2e8f0").moveTo(56, doc.y + 6).lineTo(56 + width, doc.y + 6).stroke().restore();
      doc.y += 16;
    } else if (block.type === "pagebreak") {
      doc.addPage();
    }
  }

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#94a3b8")
      .text(`AND AI · ${title} · Page ${index + 1} of ${range.count}`, 56, doc.page.height - 40, {
        width: doc.page.width - 112,
        align: "center",
        lineBreak: false,
      });
  }

  doc.end();
  return finished;
}

async function buildDocx(title, blocks) {
  const children = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
    new Paragraph({
      children: [new TextRun({ text: `Generated by AND AI · ${new Date().toLocaleString()}`, italics: true, size: 18, color: "64748b" })],
      spacing: { after: 300 },
    }),
  ];

  for (const block of blocks) {
    if (block.type === "heading") {
      const level = block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3;
      children.push(new Paragraph({ text: plainText(block.text), heading: level }));
    } else if (block.type === "paragraph") {
      children.push(
        new Paragraph({
          children: inlineRuns(block.text).map(
            (run) => new TextRun({ text: run.text, bold: run.bold, italics: run.italic, font: run.code ? "Courier New" : undefined }),
          ),
          spacing: { after: 160 },
          alignment: AlignmentType.JUSTIFIED,
        }),
      );
    } else if (block.type === "list") {
      block.items.forEach((item) => {
        children.push(
          new Paragraph({
            children: inlineRuns(item.text).map((run) => new TextRun({ text: run.text, bold: run.bold, italics: run.italic })),
            bullet: block.ordered ? undefined : { level: item.level },
            numbering: block.ordered ? { reference: "and-numbering", level: item.level } : undefined,
            spacing: { after: 60 },
          }),
        );
      });
    } else if (block.type === "code") {
      block.text.split("\n").forEach((line) => {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line || " ", font: "Courier New", size: 19 })],
            shading: { fill: "F1F5F9" },
            spacing: { after: 0 },
          }),
        );
      });
      children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
    } else if (block.type === "equation") {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: plainText(block.text), italics: true, font: "Cambria Math" })],
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 120 },
        }),
      );
    } else if (block.type === "quote") {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: plainText(block.text), italics: true, color: "475569" })],
          indent: { left: 400 },
          spacing: { after: 140 },
        }),
      );
    } else if (block.type === "table") {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: block.headers.map(
                (cell) =>
                  new TableCell({
                    shading: { fill: "EEF2FF" },
                    children: [new Paragraph({ children: [new TextRun({ text: plainText(cell), bold: true })] })],
                  }),
              ),
            }),
            ...block.rows.map(
              (row) =>
                new TableRow({
                  children: block.headers.map(
                    (_, index) =>
                      new TableCell({ children: [new Paragraph({ text: plainText(row[index] || "") })] }),
                  ),
                }),
            ),
          ],
        }),
      );
      children.push(new Paragraph({ text: "", spacing: { after: 160 } }));
    }
  }

  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "and-numbering",
          levels: [
            { level: 0, format: "decimal", text: "%1.", alignment: AlignmentType.START },
            { level: 1, format: "lowerLetter", text: "%2)", alignment: AlignmentType.START },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: "AND AI · Page ", size: 16, color: "94a3b8" }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "94a3b8" }),
                  new TextRun({ text: " of ", size: 16, color: "94a3b8" }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: "94a3b8" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

function buildXlsx(title, blocks) {
  const workbook = XLSX.utils.book_new();
  const rows = [[title], [`Generated by AND AI · ${new Date().toLocaleString()}`], []];

  for (const block of blocks) {
    if (block.type === "heading") rows.push([plainText(block.text)]);
    else if (block.type === "paragraph") rows.push([plainText(block.text)]);
    else if (block.type === "list") block.items.forEach((item) => rows.push([`${block.ordered ? "-" : "•"} ${plainText(item.text)}`]));
    else if (block.type === "equation") rows.push([plainText(block.text)]);
    else if (block.type === "code") block.text.split("\n").forEach((line) => rows.push([line]));
    else if (block.type === "table") rows.push(block.headers.map(plainText), ...block.rows.map((row) => row.map(plainText)));
  }

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 90 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Content");

  let tableIndex = 0;
  for (const block of blocks) {
    if (block.type !== "table") continue;
    tableIndex += 1;
    const tableSheet = XLSX.utils.aoa_to_sheet([block.headers, ...block.rows]);
    XLSX.utils.book_append_sheet(workbook, tableSheet, `Table ${tableIndex}`);
  }

  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

async function buildPptx(title, blocks) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_16x9";
  pptx.author = "AND AI";
  pptx.title = title;

  const cover = pptx.addSlide();
  cover.background = { color: "0B0F19" };
  cover.addText(title, { x: 0.7, y: 2.1, w: 8.6, h: 1.4, fontSize: 34, bold: true, color: "FFFFFF" });
  cover.addText("Generated by AND AI", { x: 0.7, y: 3.6, w: 8.6, h: 0.5, fontSize: 14, color: "A5B4FC" });

  let slide = null;
  let count = 0;
  const newSlide = (heading) => {
    slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    if (heading) slide.addText(heading, { x: 0.6, y: 0.4, w: 8.8, h: 0.7, fontSize: 22, bold: true, color: "1E1B4B" });
    count = 0;
  };

  for (const block of blocks) {
    if (block.type === "heading") {
      newSlide(plainText(block.text));
      continue;
    }
    if (!slide || count >= 7) newSlide("Continued");
    if (block.type === "paragraph") {
      slide.addText(plainText(block.text), { x: 0.6, y: 1.3 + count * 0.75, w: 8.8, h: 0.7, fontSize: 13, color: "334155" });
      count += 1;
    } else if (block.type === "list") {
      const items = block.items.slice(0, 7).map((item) => ({ text: plainText(item.text), options: { bullet: true } }));
      slide.addText(items, { x: 0.6, y: 1.3, w: 8.8, h: 4.6, fontSize: 13, color: "334155" });
      count = 7;
    } else if (block.type === "equation") {
      slide.addText(plainText(block.text), { x: 0.6, y: 1.3 + count * 0.75, w: 8.8, h: 0.7, fontSize: 15, italic: true, color: "4338CA" });
      count += 1;
    } else if (block.type === "table") {
      const rows = [block.headers, ...block.rows.slice(0, 6)].map((row) =>
        row.map((cell) => ({ text: plainText(cell), options: { fontSize: 10 } })),
      );
      slide.addTable(rows, { x: 0.6, y: 1.3, w: 8.8, border: { pt: 0.5, color: "CBD5E1" } });
      count = 7;
    } else if (block.type === "code") {
      slide.addText(block.text.slice(0, 600), {
        x: 0.6,
        y: 1.3,
        w: 8.8,
        h: 4.4,
        fontSize: 10,
        fontFace: "Courier New",
        color: "0F172A",
        fill: { color: "F1F5F9" },
      });
      count = 7;
    }
  }

  const data = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(data) ? data : Buffer.from(data);
}

function buildCsv(blocks) {
  const rows = [];
  for (const block of blocks) {
    if (block.type === "heading" || block.type === "paragraph" || block.type === "equation") {
      rows.push([plainText(block.text)]);
    } else if (block.type === "list") {
      block.items.forEach((item) => rows.push([plainText(item.text)]));
    } else if (block.type === "table") {
      rows.push(block.headers);
      block.rows.forEach((row) => rows.push(row));
    }
  }
  const escape = (value) => {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return Buffer.from(rows.map((row) => row.map(escape).join(",")).join("\n"), "utf8");
}

const FORMATS = {
  pdf: { ext: ".pdf", mime: "application/pdf", build: (title, blocks) => buildPdf(title, blocks) },
  docx: {
    ext: ".docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    build: (title, blocks) => buildDocx(title, blocks),
  },
  xlsx: {
    ext: ".xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    build: (title, blocks) => buildXlsx(title, blocks),
  },
  pptx: {
    ext: ".pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    build: (title, blocks) => buildPptx(title, blocks),
  },
  csv: { ext: ".csv", mime: "text/csv; charset=utf-8", build: (_title, blocks) => buildCsv(blocks) },
  txt: {
    ext: ".txt",
    mime: "text/plain; charset=utf-8",
    build: (title, blocks) => Buffer.from(`${title}\n\n${blocksToText(blocks)}`, "utf8"),
  },
  md: {
    ext: ".md",
    mime: "text/markdown; charset=utf-8",
    build: (title, blocks) => Buffer.from(`# ${title}\n\n${blocksToText(blocks)}`, "utf8"),
  },
};

function blocksToText(blocks) {
  return blocks
    .map((block) => {
      if (block.type === "heading") return `\n${plainText(block.text)}\n`;
      if (block.type === "paragraph") return plainText(block.text);
      if (block.type === "list") return block.items.map((item) => `- ${plainText(item.text)}`).join("\n");
      if (block.type === "equation") return plainText(block.text);
      if (block.type === "code") return block.text;
      if (block.type === "quote") return `> ${plainText(block.text)}`;
      if (block.type === "table") return [block.headers, ...block.rows].map((row) => row.join(" | ")).join("\n");
      return "";
    })
    .join("\n\n");
}

function validate(format, buffer) {
  if (!buffer || buffer.length < 16) {
    throw new ApiError(500, "The generated file came out empty, so it was not saved.", "file_generation_failed");
  }
  if (format === "pdf" && buffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new ApiError(500, "The PDF could not be validated and was not saved.", "file_generation_failed");
  }
  if (["docx", "xlsx", "pptx"].includes(format) && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new ApiError(500, `The ${format.toUpperCase()} file could not be validated and was not saved.`, "file_generation_failed");
  }
}

export async function generateDocument({ format, title, content, blocks }) {
  const spec = FORMATS[format];
  if (!spec) throw new ApiError(400, `Unsupported format "${format}"`, "unsupported_format");
  const parsed = blocks && blocks.length ? blocks : parseMarkdown(content || "");
  if (!parsed.length) throw new ApiError(400, "There is no content to put in the file yet.", "empty_content");
  const buffer = await spec.build(title || "AND AI Document", parsed);
  validate(format, buffer);
  return { buffer, extension: spec.ext, mime: spec.mime };
}
