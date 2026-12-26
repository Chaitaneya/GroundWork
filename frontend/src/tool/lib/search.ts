// Search inside one PDF, in the browser. BM25 keyword ranking: no model to
// download, no key needed, and it is instant on a thousand pages.
//
// A passage never crosses a page break, so the page number on a result is the
// page the words are on.

import { estimateTokens } from "./text";

export interface Page {
  page: number;
  text: string;
}
export type Passage = Page;

const PASSAGE_CHARS = 1200;
const OVERLAP_CHARS = 150;

const STOPWORDS = new Set(
  ("a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my of on or " +
    "our should so than that the their them then there these they this those to was we were what when where which who why will with would you your " +
    "about tell explain give show please pdf document file page").split(" "),
);

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function terms(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    if (CJK.test(raw)) {
      // These scripts have no spaces between words, so index pairs of characters.
      const chars = [...raw];
      if (chars.length === 1) out.push(raw);
      for (let i = 0; i + 1 < chars.length; i++) out.push(chars[i] + chars[i + 1]);
    } else {
      out.push(stem(raw));
    }
  }
  return out;
}

export function contentTerms(text: string): string[] {
  const all = text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return terms(all.filter((w) => !STOPWORDS.has(w)).join(" "));
}

export function splitPage(page: Page): Passage[] {
  const text = page.text.trim();
  if (!text) return [];
  const out: Passage[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + PASSAGE_CHARS, text.length);
    if (end < text.length) {
      const window = text.slice(start + PASSAGE_CHARS / 2, end);
      const cut = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" "));
      if (cut > 0) end = start + PASSAGE_CHARS / 2 + cut;
    }
    out.push({ page: page.page, text: text.slice(start, end).trim() });
    if (end >= text.length) break;
    start = Math.max(end - OVERLAP_CHARS, start + 1);
  }
  return out;
}

interface Entry {
  passage: Passage;
  counts: Map<string, number>;
  length: number;
}

export class PdfIndex {
  readonly pages: Page[];
  readonly totalTokens: number;
  private entries: Entry[] = [];
  private docFreq = new Map<string, number>();
  private avgLength = 1;

  constructor(pages: Page[]) {
    this.pages = pages;
    this.totalTokens = pages.reduce((n, p) => n + estimateTokens(p.text), 0);
    for (const page of pages) {
      for (const passage of splitPage(page)) {
        const words = terms(passage.text);
        const counts = new Map<string, number>();
        for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
        for (const w of counts.keys()) this.docFreq.set(w, (this.docFreq.get(w) ?? 0) + 1);
        this.entries.push({ passage, counts, length: words.length });
      }
    }
    if (this.entries.length) {
      this.avgLength = this.entries.reduce((n, e) => n + e.length, 0) / this.entries.length || 1;
    }
  }

  search(query: string, limit = 20): Passage[] {
    const words = [...new Set(contentTerms(query))];
    if (!words.length) return [];
    const total = this.entries.length;
    const scored: { score: number; i: number }[] = [];
    this.entries.forEach((entry, i) => {
      let score = 0;
      for (const w of words) {
        const tf = entry.counts.get(w);
        if (!tf) continue;
        const df = this.docFreq.get(w)!;
        const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
        score += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * entry.length) / this.avgLength));
      }
      if (score > 0) scored.push({ score, i });
    });
    scored.sort((a, b) => b.score - a.score || a.i - b.i);
    return scored.slice(0, limit).map((s) => this.entries[s.i].passage);
  }

  /** Passages spread across the whole file, for "summarize this" questions
   *  that share no words with any one page. */
  private spread(budget: number): Passage[] {
    const all = this.entries.map((e) => e.passage);
    const perPassage = PASSAGE_CHARS / 4;
    const want = Math.max(1, Math.floor(budget / perPassage));
    if (all.length <= want) return all;
    const opening = Math.max(1, Math.floor(want * 0.4));
    const rest = want - opening;
    const picked = all.slice(0, opening);
    for (let i = 0; i < rest; i++) {
      picked.push(all[opening + Math.floor(((i + 0.5) * (all.length - opening)) / rest)]);
    }
    return [...new Set(picked)];
  }

  /** What to send with a question. The whole PDF if it fits the budget,
   *  otherwise the passages that match best, in reading order. */
  contextFor(question: string, budget: number, previousQuestion = ""): { passages: Passage[]; whole: boolean } {
    if (this.totalTokens <= budget) return { passages: this.pages.filter((p) => p.text.trim()), whole: true };
    const isShortFollowUp = contentTerms(question).length < 3;
    const hits = this.search(isShortFollowUp ? `${question} ${previousQuestion}` : question);
    const candidates = hits.length ? hits : this.spread(budget);
    const chosen: Passage[] = [];
    let used = 0;
    for (const passage of candidates) {
      const cost = estimateTokens(passage.text) + 8;
      if (used + cost > budget) continue;
      chosen.push(passage);
      used += cost;
    }
    return { passages: chosen.sort((a, b) => a.page - b.page), whole: false };
  }
}
