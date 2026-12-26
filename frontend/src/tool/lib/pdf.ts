// Opens a PDF inside the browser. The file is never uploaded.
// pdf.js is a big library, so it loads the first time someone needs it.

import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Page } from "./search";
import type { Range } from "./text";

/** A run of text and where it sits on the page, in PDF units. */
interface Piece {
  start: number;
  end: number;
  x: number;
  y: number;
  /** Along the line. */
  width: number;
  height: number;
  /** Which way the line runs. A page stored sideways has [0, 1] or [0, -1]. */
  along: [number, number];
}

export interface PdfPage extends Page {
  pieces: Piece[];
  width: number;
  height: number;
  /** PDF units to top-left page units, rotation included. */
  transform: number[];
}

export interface OpenPdf {
  /** Different for each file you open, even the same one twice. */
  id: number;
  name: string;
  doc: PDFDocumentProxy;
  pages: PdfPage[];
  /** The numbers of pages with next to no text of their own. */
  silent: number[];
}

export class PdfError extends Error {}

/** A page with fewer letters is a picture, perhaps with "Scanned by CamScanner" on it. */
const A_FEW = 40;

/** How much there is to read. A Chinese, Japanese or Korean character says about
 *  as much as three letters. */
function letters(text: string): number {
  const dense = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu);
  return text.trim().length + 2 * (dense?.length ?? 0);
}

/** Pages with next to no text of their own. A line that most pages share, like
 *  a stamp or a footer, doesn't count. */
export function silentPages(pages: { page: number; text: string }[]): number[] {
  const linesOf = (p: { text: string }) => p.text.split("\n").map((line) => line.trim());
  const shared = new Map<string, number>();
  for (const page of pages) for (const line of new Set(linesOf(page))) shared.set(line, (shared.get(line) ?? 0) + 1);
  const own = (line: string) => pages.length < 3 || shared.get(line)! <= pages.length / 2;
  return pages.filter((p) => letters(linesOf(p).filter(own).join("")) < A_FEW).map((p) => p.page);
}

let opened = 0;

let library: Promise<typeof import("pdfjs-dist")> | null = null;

/** The "legacy" build, because the normal one needs a browser from this year.
 *  On an older phone it couldn't open any PDF at all. */
export function loadPdfLibrary() {
  library ??= Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  library.catch(() => (library = null)); // a dropped connection can be retried
  return library;
}

export async function openPdf(file: File, onProgress: (done: number, total: number) => void): Promise<OpenPdf> {
  let pdfjs;
  try {
    pdfjs = await loadPdfLibrary();
  } catch {
    throw new PdfError("The PDF reader didn’t load. Check your connection and try again.");
  }
  let doc: PDFDocumentProxy;
  try {
    doc = await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: "/pdfjs/cmaps/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
      iccUrl: "/pdfjs/iccs/",
    }).promise;
  } catch (err) {
    if ((err as Error).name === "PasswordException") {
      throw new PdfError("This PDF has a password. Remove the password, then drop it in again.");
    }
    if (!/\.pdf$/i.test(file.name) && /\.\w{2,5}$/.test(file.name)) throw new PdfError("This isn’t a PDF. Save it as a PDF first, then try again.");
    throw new PdfError("This file didn’t open as a PDF. It may be damaged or a different file type.");
  }

  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    let text = "";
    const pieces: Piece[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      if (item.str.trim()) {
        const size = Math.hypot(item.transform[0], item.transform[1]) || 1;
        pieces.push({
          start: text.length,
          end: text.length + item.str.length,
          x: item.transform[4],
          y: item.transform[5],
          width: item.width,
          height: item.height || Math.hypot(item.transform[2], item.transform[3]),
          along: [item.transform[0] / size, item.transform[1] / size],
        });
      }
      text += item.str;
      if (item.hasEOL) text += "\n";
    }
    const { width, height, transform } = page.getViewport({ scale: 1 });
    pages.push({ page: n, text, pieces, width, height, transform });
    page.cleanup();
    onProgress(n, doc.numPages);
  }

  if (pages.every((p) => letters(p.text) < A_FEW)) {
    void doc.loadingTask.destroy();
    throw new PdfError("There’s no text to read in this PDF. It’s probably a scan, and scans aren’t supported yet.");
  }
  return { id: ++opened, name: file.name, doc, pages, silent: silentPages(pages) };
}

/** Roughly how wide a letter is. A PDF gives the width of a run of text and not
 *  of each letter, and counting an "i" like a "w" puts a mark's end mid-letter. */
function weight(char: string): number {
  if (/[\s.,:;'’‘"!|()[\]ijlftrI1-]/.test(char)) return 0.55;
  if (/[mwMW@%—]/.test(char)) return 1.55;
  return /\p{Lu}/u.test(char) ? 1.25 : 1;
}

function widthOf(text: string): number {
  let sum = 0;
  for (const char of text) sum += weight(char);
  return sum;
}

/** A highlight, as a share of the page (0 to 1), so it fits at any zoom. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function boxesFor(page: PdfPage, ranges: Range[]): Box[] {
  const [a, b, c, d, e, f] = page.transform;
  const boxes: Box[] = [];
  for (const { start, end } of ranges) {
    for (const piece of page.pieces) {
      const from = Math.max(start, piece.start);
      const to = Math.min(end, piece.end);
      if (from >= to) continue;
      const unit = piece.width / widthOf(page.text.slice(piece.start, piece.end));
      const [dx, dy] = piece.along;
      const s1 = widthOf(page.text.slice(piece.start, from)) * unit;
      const s2 = widthOf(page.text.slice(piece.start, to)) * unit;
      const low = -piece.height * 0.24;
      const high = piece.height * 0.92;
      // Two opposite corners. "Up" is the line's direction, turned a quarter.
      const x1 = piece.x + s1 * dx - low * dy;
      const y1 = piece.y + s1 * dy + low * dx;
      const x2 = piece.x + s2 * dx - high * dy;
      const y2 = piece.y + s2 * dy + high * dx;
      const xs = [a * x1 + c * y1 + e, a * x2 + c * y2 + e];
      const ys = [b * x1 + d * y1 + f, b * x2 + d * y2 + f];
      boxes.push({
        left: Math.min(...xs) / page.width,
        top: Math.min(...ys) / page.height,
        width: Math.abs(xs[1] - xs[0]) / page.width,
        height: Math.abs(ys[1] - ys[0]) / page.height,
      });
    }
  }
  return joinLines(boxes, page.width / page.height);
}

/** A PDF often stores each word on its own. Join the pieces of one printed
 *  line, so the highlighter makes one stroke. */
function joinLines(boxes: Box[], shape: number): Box[] {
  const lines: Box[] = [];
  for (const box of boxes) {
    const last = lines.at(-1);
    const sameLine = last && Math.abs(last.top + last.height / 2 - box.top - box.height / 2) < Math.min(last.height, box.height) * 0.6;
    const gap = last ? (box.left - last.left - last.width) * shape : 0; // in units of page height, like box.height
    if (last && sameLine && gap > -box.height && gap < box.height * 1.6) {
      const right = Math.max(last.left + last.width, box.left + box.width);
      const bottom = Math.max(last.top + last.height, box.top + box.height);
      last.top = Math.min(last.top, box.top);
      last.width = right - last.left;
      last.height = bottom - last.top;
    } else {
      lines.push({ ...box });
    }
  }
  return lines;
}
