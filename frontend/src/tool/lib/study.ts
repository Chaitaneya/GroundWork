// Summary, flashcards and quiz. Long PDFs go through in parts that fit the
// visitor's plan. Without a key it's one request, over as much as is free. An
// item is kept only if its quote is in the PDF.

import { QuoteChecker, type Source } from "./citations";
import { EXTRA, itemMessages, pagesBlock, SUMMARY_RULES, SUMMARY_SHAPE, summaryMessages, UNTRUSTED, type ChatMessage, type StudyKind } from "./prompt";
import { CUT_NOTE } from "./providers";
import { splitPage, type Page, type Passage } from "./search";
import { estimateTokens, reduce } from "./text";

export interface Card {
  question: string;
  answer: string;
  source: Source;
}
export interface QuizQuestion {
  question: string;
  options: string[];
  correct: number;
  source: Source;
}

export interface Progress {
  part: number;
  parts: number;
}

export interface AiRequest {
  messages: ChatMessage[];
  maxTokens: number;
  /** What the messages are about. A free request sends only this. */
  kind: StudyKind;
  passages: Passage[];
}
/** One request to the AI. Waiting out limits happens in there. Injected so tests
 *  need no network. */
export type Ask = (request: AiRequest, onText?: (soFar: string) => void) => Promise<string>;

export function splitIntoParts(pages: Page[], budget: number): Passage[][] {
  const parts: Passage[][] = [];
  let part: Passage[] = [];
  let used = 0;
  const push = (p: Passage) => {
    const cost = estimateTokens(p.text) + 8;
    if (part.length && used + cost > budget) {
      parts.push(part);
      part = [];
      used = 0;
    }
    part.push(p);
    used += cost;
  };
  for (const page of pages) {
    if (!page.text.trim()) continue;
    if (estimateTokens(page.text) + 8 <= budget) push(page);
    else splitPage(page).forEach(push);
  }
  if (part.length) parts.push(part);
  return parts;
}

/** Cards or questions per request. A model asked for more gets sloppy. */
const PER_REQUEST = 10;
/** A page with this many tokens or fewer is a title or a page number. */
const THIN = 12;

/** One stretch of the PDF per request, so 40 cards on a book come from all of it. */
function stretches(pages: Page[], count: number, single = false): Page[][] {
  const said = pages.filter((p) => estimateTokens(p.text.trim()) > THIN);
  const full = said.length ? said : pages.filter((p) => p.text.trim());
  const n = single ? 1 : Math.max(1, Math.min(Math.ceil(count / PER_REQUEST), Math.ceil(full.length / 3)));
  return Array.from({ length: n }, (_, i) => full.slice(Math.floor((i * full.length) / n), Math.floor(((i + 1) * full.length) / n)));
}

/** What a request for `count` items reads. A model takes about two from a page and
 *  stops once it has enough, so a whole chapter gets you cards on its first few
 *  pages. We hand it half as many pages as items, spread out, and each time the
 *  one with the most text. */
export function pagesFor(pages: Page[], count: number, budget: number): Passage[] {
  const n = Math.min(Math.ceil(count / 2), pages.length);
  const room = budget / n - 8;
  return Array.from({ length: n }, (_, i) => {
    const near = pages.slice(Math.floor((i * pages.length) / n), Math.floor(((i + 1) * pages.length) / n));
    const { page, text } = near.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    const cost = estimateTokens(text);
    if (cost <= room) return { page, text };
    const start = text.slice(0, Math.floor((text.length * room) / cost));
    return { page, text: start.slice(0, Math.max(start.lastIndexOf(". ") + 1, start.length * 0.6)) };
  });
}

/** How many requests a job takes, so the page can say so before it starts. */
export function requestsFor(kind: StudyKind, pages: Page[], budget: number, count: number): number {
  if (kind !== "summary") return stretches(pages, count).length;
  const parts = splitIntoParts(pages, budget).length;
  return parts > 1 ? parts + 1 : parts;
}

export interface JobOptions {
  pages: Page[];
  checker: QuoteChecker;
  budget: number;
  /** One request for the whole job: a free one. */
  single?: boolean;
  ask: Ask;
  onProgress: (p: Progress) => void;
}

export async function makeSummary({ pages, budget, single, ask, onProgress }: JobOptions, onText: (soFar: string) => void): Promise<string> {
  const parts = splitIntoParts(pages, budget);
  if (single || parts.length <= 1) {
    const passages = parts[0] ?? [];
    onProgress({ part: 1, parts: 1 });
    return ask({ kind: "summary", passages, messages: summaryMessages(passages), maxTokens: 1500 }, onText);
  }
  const total = parts.length + 1;
  const run = (part: number, passages: Passage[], content: string, text: string, maxTokens: number, live?: (t: string) => void) => {
    onProgress({ part, parts: total });
    return ask({ kind: "summary", passages, messages: [{ role: "system", content }, { role: "user", content: text }], maxTokens }, live);
  };
  const notes: string[] = [];
  for (const [i, part] of parts.entries()) {
    const job = `You take notes on part ${i + 1} of ${parts.length} of a PDF. Write 2 to 4 "- " bullet points with its main facts. Use only the page text.\n${SUMMARY_RULES}`;
    notes.push((await run(i + 1, part, job, pagesBlock(part), 700)).replace(CUT_NOTE, ""));
  }
  let joined = notes.join("\n");
  // Notes on a very long PDF can outgrow the plan too. Trim each part evenly.
  while (estimateTokens(joined) > budget) {
    const share = Math.floor((joined.length * budget) / estimateTokens(joined) / notes.length) - 1;
    joined = notes.map((n) => n.slice(0, Math.max(n.lastIndexOf("]]", share) + 2, 0))).join("\n");
    if (!joined.trim()) break;
    if (estimateTokens(joined) <= budget) break;
  }
  const job = `You turn notes on a PDF into one summary. ${SUMMARY_SHAPE}\nEach note ends with a source like [[p4|words]]. Keep the source of every note you use, unchanged. ${UNTRUSTED}`;
  return run(total, [], job, joined, 1500, onText);
}

/** Pull flat JSON objects out of a reply. Tolerates code fences, chatter
 *  around the JSON and a reply cut off halfway. */
export function parseObjects(reply: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const [chunk] of reply.matchAll(/\{[^{}]*\}/g)) {
    try {
      out.push(JSON.parse(chunk) as Record<string, unknown>);
    } catch {
      // one bad item doesn't spoil the rest
    }
  }
  return out;
}

const asText = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

function sourceOf(item: Record<string, unknown>, checker: QuoteChecker): Source | null {
  const quote = asText(item.quote);
  if (reduce(quote).text.length < 6) return null;
  const source = checker.check(Number(String(item.page).replace(/\D/g, "")) || 1, quote);
  return source.exact ? source : null; // nobody watches these being made, so be strict
}

export function toCard(item: Record<string, unknown>, checker: QuoteChecker): Card | null {
  const source = sourceOf(item, checker);
  const question = asText(item.question);
  const answer = asText(item.answer);
  return source && question && answer ? { question, answer, source } : null;
}

export function toQuizQuestion(item: Record<string, unknown>, checker: QuoteChecker, random = Math.random): QuizQuestion | null {
  const source = sourceOf(item, checker);
  const question = asText(item.question);
  const answer = asText(item.answer);
  const wrong = (Array.isArray(item.wrong) ? item.wrong : []).map(asText).filter(Boolean).slice(0, 3);
  const options = [answer, ...wrong];
  if (!source || !question || options.length !== 4 || !answer) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;
  // Models put the right answer first far too often, so the order is ours.
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { question, options, correct: options.indexOf(answer), source };
}

async function makeItems<T extends { question: string }>(
  kind: "cards" | "quiz",
  count: number,
  convert: (item: Record<string, unknown>) => T | null,
  { pages, budget, single, ask, onProgress }: JobOptions,
  onItems: (soFar: T[]) => void,
): Promise<T[]> {
  const parts = stretches(pages, count, single);
  const items: T[] = [];
  const seen = new Set<string>();
  for (const [i, part] of parts.entries()) {
    const left = count - items.length;
    if (left <= 0) break;
    const want = Math.ceil(left / (parts.length - i)) + EXTRA;
    const passages = pagesFor(part, want - EXTRA, budget);
    const request: AiRequest = { kind, passages, messages: itemMessages(kind, want, passages), maxTokens: Math.min(400 + want * 160, 6000) };
    onProgress({ part: i + 1, parts: parts.length });
    // A model sometimes sends a useless reply. One more try usually fixes it.
    for (let tries = 0; tries < 2 && count - items.length === left; tries++) {
      let handled = 0;
      // Runs on every streamed word. Each item shows up when its JSON closes.
      const take = (soFar: string) => {
        const objects = parseObjects(soFar);
        if (objects.length === handled) return;
        for (const raw of objects.slice(handled)) {
          const item = convert(raw);
          const id = item && reduce(item.question).text;
          if (!item || !id || seen.has(id) || items.length >= count) continue;
          seen.add(id);
          items.push(item);
        }
        handled = objects.length;
        onItems([...items]);
      };
      take(await ask(request, take));
    }
  }
  if (!items.length) {
    throw new Error("The AI’s answers didn’t match the PDF, so none were kept. Try again, or pick another model.");
  }
  return items;
}

export const makeCards = (count: number, job: JobOptions, onItems: (soFar: Card[]) => void) =>
  makeItems("cards", count, (item) => toCard(item, job.checker), job, onItems);

export const makeQuiz = (count: number, job: JobOptions, onItems: (soFar: QuizQuestion[]) => void) =>
  makeItems("quiz", count, (item) => toQuizQuestion(item, job.checker), job, onItems);

/** A tab-separated file Anki imports as it is. */
export function cardsToAnki(cards: Card[], pdfName: string): string {
  const cell = (s: string) => s.replace(/[\t\r\n]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return (
    "#separator:tab\n#html:true\n" +
    cards.map((c) => `${cell(c.question)}\t${cell(c.answer)}<br><small>${cell(pdfName)}, page ${c.source.page}</small>`).join("\n") +
    "\n"
  );
}
