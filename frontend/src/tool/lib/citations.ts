// Turns "...two years [[p3|covered for a period of two years]]." into text and
// checked sources. The check is code, not the model: the words must be in the
// PDF.

import { findQuote, reduce, type Range, type Reduced } from "./text";
import { contentTerms, type Page } from "./search";

export interface Source {
  quote: string;
  /** The page the words are on. Corrected if the model named the wrong page. */
  page: number;
  ranges: Range[];
  /** The words, or a line close to them, are in the PDF. */
  found: boolean;
  /** Word for word. False with found means: this is the closest line. */
  exact: boolean;
}

export type Segment = { type: "text"; text: string } | { type: "source"; source: Source };

const words = (s: string) =>
  new Set((s.normalize("NFKC").toLowerCase().match(/\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{M}]+/gu) ?? []));

/** Words that flip a fact when they change: spelled-out numbers and negations.
 *  English only, so in other languages a close match deserves a closer look. */
const FACT_WORDS = new Set(
  ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen " +
    "twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion half third quarter double triple once twice " +
    "no not never none without cannot isn wasn aren weren don doesn didn won wouldn can couldn shouldn " +
    "less more fewer least most before after above below under over minimum maximum increase increased decrease decreased").split(" "),
);
const NEGATIONS = ["no", "not", "never", "none", "without", "cannot"];
const isFact = (w: string) => /\p{N}/u.test(w) || FACT_WORDS.has(w);

/** Every sentence on a page, then every stretch between commas. */
function linesOf(text: string): Range[] {
  const out: Range[] = [];
  for (const pattern of [/(?:[^.!?。！？]|[.](?=\p{N}))+/gu, /(?:[^.!?。！？,;:，；：]|[.,:](?=\p{N}))+/gu]) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index + m[0].length - m[0].trimStart().length;
      const end = start + m[0].trim().length;
      // A table with no full stops reads as one endless sentence. Skip those.
      if (end > start && end - start <= 600) out.push({ start, end });
    }
  }
  return out;
}

/** The line that shares most words with a quote. It must hold four fifths
 *  of them, and all the words that carry a number or a "not". */
function closestLine(pages: Page[], quote: string): { page: number; range: Range; text: string } | null {
  const wanted = [...words(quote)];
  if (wanted.length < 5) return null;
  const facts = wanted.filter(isFact);
  let best: { page: number; range: Range; text: string } | null = null;
  let bestScore = 0.8;
  for (const page of pages) {
    for (const { start, end } of linesOf(page.text)) {
      const text = page.text.slice(start, end);
      const here = words(text);
      if (!facts.every((w) => here.has(w))) continue;
      if (NEGATIONS.some((w) => here.has(w) && !wanted.includes(w))) continue;
      const score = wanted.filter((w) => here.has(w)).length / wanted.length;
      if (score < bestScore || (best && score === bestScore)) continue;
      best = { page: page.page, range: { start, end }, text };
      bestScore = score;
    }
  }
  return best;
}

/** The line that best backs up a claim the AI made without quoting anything.
 *  It must hold more than half of the claim's meaningful words, every number
 *  in it, and agree on whether there's a "not". */
function nearestLine(pages: Page[], claim: string): { page: number; text: string } | null {
  const wanted = new Set(contentTerms(claim));
  const said = words(claim);
  const numbers = [...said].filter((w) => /\p{N}/u.test(w));
  const denies = NEGATIONS.some((w) => said.has(w));
  let best: { page: number; text: string } | null = null;
  let bestScore = 0.5;
  for (const page of pages) {
    for (const { start, end } of linesOf(page.text)) {
      const text = page.text.slice(start, end);
      const shared = new Set(contentTerms(text).filter((w) => wanted.has(w))).size;
      if (shared < 3 || shared / wanted.size <= bestScore) continue;
      const here = words(text);
      if (!numbers.every((n) => here.has(n)) || NEGATIONS.some((w) => here.has(w)) !== denies) continue;
      best = { page: page.page, text };
      bestScore = shared / wanted.size;
    }
  }
  if (!best) return null;
  // Headings and table rows end without a full stop, so they stick to the
  // sentence. Drop printed lines at either end that back up nothing new.
  let printed = best.text.split("\n");
  const backs = (lines: string[]) => new Set(contentTerms(lines.join(" ")).filter((w) => wanted.has(w))).size;
  while (printed.length > 1 && backs(printed.slice(1)) === backs(printed)) printed = printed.slice(1);
  while (printed.length > 1 && backs(printed.slice(0, -1)) === backs(printed)) printed = printed.slice(0, -1);
  return { page: best.page, text: printed.join("\n").trim() };
}

/** Some models forget to quote, whatever you tell them. Then our own code
 *  looks for the line behind each claim, in the pages the AI was shown, and
 *  adds it as a close match. */
export function backUp(answer: string, checker: Pick<QuoteChecker, "check">, shown: Page[]): { answer: string; ours: boolean } {
  if (parseAnswer(answer, checker).some((s) => s.type === "source")) return { answer, ours: false };
  let last = "";
  const lines = tidy(answer).split("\n").map((line) => {
    if (/^\s*#/.test(line)) return line;
    const [, bullet, rest] = /^(\s*(?:[-*•]|\d+[.)])\s+)?([\s\S]*)$/.exec(line)!;
    const claims = rest.split(/(?<=[.!?])\s+(?=\S)/).map((claim) => {
      const near = nearestLine(shown, claim);
      if (!near || near.text === last) return claim;
      last = near.text;
      return `${claim} [[p${near.page}|~${near.text}]]`;
    });
    return (bullet ?? "") + claims.join(" ");
  });
  return { answer: lines.join("\n"), ours: true };
}

export class QuoteChecker {
  private pages: Page[];
  private cache = new Map<number, Reduced>();
  private checked = new Map<string, Source>();
  constructor(pages: Page[]) {
    this.pages = pages;
  }

  private on(page: Page, quote: string): Range[] | null {
    let reduced = this.cache.get(page.page);
    if (!reduced) this.cache.set(page.page, (reduced = reduce(page.text)));
    return findQuote(page.text, quote, reduced);
  }

  /** Answers are re-read on every streamed word, so remember each result. */
  check(claimedPage: number, quote: string): Source {
    const id = `${claimedPage}|${quote}`;
    let source = this.checked.get(id);
    if (!source) {
      // "~" marks a line that our code picked. It's in the PDF word for word,
      // but the AI never pointed at it, so it counts as a close match.
      const picked = quote.startsWith("~");
      source = this.look(claimedPage, picked ? quote.slice(1) : quote);
      if (picked) source = { ...source, exact: false };
      this.checked.set(id, source);
    }
    return source;
  }

  private look(claimedPage: number, quote: string): Source {
    const clean = quote.trim().replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, "");
    const claimed = this.pages.find((p) => p.page === claimedPage);
    const others = this.pages
      .filter((p) => p !== claimed)
      .sort((a, b) => Math.abs(a.page - claimedPage) - Math.abs(b.page - claimedPage));
    const order = claimed ? [claimed, ...others] : others;
    for (const page of order) {
      const ranges = this.on(page, clean);
      if (ranges) return { quote: clean, page: page.page, ranges, found: true, exact: true };
    }
    // Models copy a long passage and slip on one word. Keep the sentences that
    // are word for word, and show only those.
    const sentences = clean.split(/(?<=[.!?。！？])\s*/).filter((s) => reduce(s).text.length >= 16);
    if (sentences.length > 1) {
      for (const page of order) {
        const kept = sentences.flatMap((s) => {
          const ranges = this.on(page, s);
          return ranges ? [{ s, ranges }] : [];
        });
        if (kept.length) {
          return { quote: kept.map((k) => k.s.trim()).join(" … "), page: page.page, ranges: kept.flatMap((k) => k.ranges), found: true, exact: true };
        }
      }
    }
    const near = closestLine(order, clean);
    if (near) return { quote: near.text, page: near.page, ranges: [near.range], found: true, exact: false };
    return { quote: clean, page: claimedPage, ranges: [], found: false, exact: false };
  }
}

/** A page number with no words to check, like [[p1]] or [[p1, p2]]. There's
 *  nothing to verify, so it isn't a source. */
const BARE = /\s*\[\[\s*(?:(?:p(?:ages?|\.)?\s*)?\d+\s*[,;&–-]?\s*)+\]\]/gi;

/** Words in brackets with no page, like "it is [[not known]]". Models do this
 *  to part of a sentence now and then. The words belong to the sentence. */
const PAGELESS = /\[\[([^|[\]]+)\]\]/g;

const tidy = (answer: string) => answer.replace(BARE, "").replace(PAGELESS, "$1");

const MARKER = /\[\[\s*(?:p(?:age|\.)?\s*)?(\d+)\s*\|([\s\S]*?)\]\]/gi;

/** A sentence that needs the words in the brackets, like "At low light, [[p5|light
 *  is the limit]]". You'd see "At low light, Page 5", so print the words as well.
 *  Knows English connecting words, and commas and colons in any language. */
const LEANS = /(?:[,:，：、]|\b(?:which|that|meaning|because|and|or|but|is|are|was|were|the|a|an|of|as|if|when|while|says?|states?))\s*$/i;
const leans = (before: string) => LEANS.test(before) && /[\p{L}\p{N}]/u.test(before.replace(LEANS, ""));

/** Split an answer into text and sources. Safe to call on a half-streamed
 *  answer: an unfinished marker at the end stays hidden until it closes. */
export function parseAnswer(raw: string, checker: Pick<QuoteChecker, "check">): Segment[] {
  let text = tidy(raw.replace(/【/g, "[[").replace(/】/g, "]]"));
  const open = text.lastIndexOf("[[");
  if (open !== -1 && text.indexOf("]]", open) === -1) text = text.slice(0, open);
  else if (text.endsWith("[")) text = text.slice(0, -1);

  const segments: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(MARKER)) {
    const before = text.slice(last, m.index);
    // "~" is a line our own code added after a finished sentence.
    const words = m[2].startsWith("~") || !leans(before) ? before : `${before.trimEnd()} ${m[2].trim()}`;
    if (words) segments.push({ type: "text", text: words });
    segments.push({ type: "source", source: checker.check(Number(m[1]), m[2]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ type: "text", text: text.slice(last) });
  return segments;
}
