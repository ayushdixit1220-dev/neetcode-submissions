import path from "node:path";
import { createRequire } from "node:module";
import mammoth from "mammoth";
import JSZip from "jszip";
import { ApiError } from "../util/errors.js";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse/lib/pdf-parse.js");
const XLSX = require("xlsx");

const TEXT_EXT = new Set([".txt", ".md", ".markdown", ".csv", ".json", ".html", ".rtf", ".tex"]);
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"]);

function extOf(name) {
  return path.extname(name || "").toLowerCase();
}

function stripXml(xml) {
  return xml
    .replace(/<a:p[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdf(buffer) {
  const data = await pdfParse(buffer);
  const text = (data.text || "").trim();
  const warnings = [];
  if (text.length < 40) {
    warnings.push(
      "This PDF has little or no selectable text, so it looks like a scan. Export the pages as images (PNG/JPG) and upload them so the OCR step can read them.",
    );
  }
  return { text, pages: data.numpages || 0, warnings };
}

async function extractDocx(buffer) {
  const result = await mammoth.extractRawText({ buffer });
  return { text: (result.value || "").trim(), pages: 0, warnings: result.messages?.length ? ["Some DOCX formatting was simplified."] : [] };
}

async function extractPptx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/)[1]) - Number(b.match(/slide(\d+)/)[1]));
  const parts = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async("string");
    parts.push(stripXml(xml));
  }
  return { text: parts.filter(Boolean).join("\n\n"), pages: slideFiles.length, warnings: [] };
}

function extractSheet(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const parts = [];
  for (const sheetName of workbook.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
    if (csv.trim()) parts.push(`# Sheet: ${sheetName}\n${csv.trim()}`);
  }
  return { text: parts.join("\n\n"), pages: workbook.SheetNames.length, warnings: [] };
}

async function extractImage(buffer) {
  let createWorker;
  try {
    ({ createWorker } = await import("tesseract.js"));
  } catch {
    throw new ApiError(503, "The OCR engine is not installed on the server.", "ocr_unavailable");
  }
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(buffer);
    return { text: (data.text || "").trim(), pages: 1, warnings: [] };
  } finally {
    await worker.terminate().catch(() => {});
  }
}

export async function extractText(buffer, filename) {
  const ext = extOf(filename);
  try {
    if (ext === ".pdf") return await extractPdf(buffer);
    if (ext === ".docx") return await extractDocx(buffer);
    if (ext === ".pptx") return await extractPptx(buffer);
    if (ext === ".xlsx" || ext === ".xls" || ext === ".csv") return extractSheet(buffer);
    if (IMAGE_EXT.has(ext)) return await extractImage(buffer);
    if (TEXT_EXT.has(ext) || !ext) {
      return { text: buffer.toString("utf8").trim(), pages: 0, warnings: [] };
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(422, `We could not read this ${ext || "file"}. It may be corrupted or password-protected.`, "extract_failed");
  }
  throw new ApiError(415, `Unsupported file type "${ext}". Upload PDF, DOCX, PPTX, XLSX, CSV, TXT, MD or an image.`, "unsupported_file");
}

export const SUPPORTED_UPLOAD_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".pptx",
  ".xlsx",
  ".xls",
  ".csv",
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
];
