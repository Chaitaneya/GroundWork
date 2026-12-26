import { describe, expect, it, vi } from "vitest";
import { QuoteChecker } from "./citations";
import { AiError } from "./providers";
import { cardsToAnki, makeCards, makeQuiz, makeSummary, pagesFor, parseObjects, requestsFor, splitIntoParts, toQuizQuestion, type Ask } from "./study";
import { estimateTokens } from "./text";

const pages = Array.from({ length: 12 }, (_, i) => ({
  page: i + 1,
  text: `Fact number ${i + 1} says the bridge span is ${i + 1}00 metres long. ` + "Plain filler words follow here. ".repeat(20),
}));
const checker = new QuoteChecker(pages);
const card = (n: number, quote = `the bridge span is ${n}00 metres`) =>
  JSON.stringify({ question: `How long is span ${n}?`, answer: `${n}00 metres`, page: n, quote });
const job = (ask: Ask, budget = 100_000) => ({ pages, checker, budget, ask, onProgress: () => {} });

describe("splitIntoParts", () => {
  it("keeps every page and respects the budget", () => {
    const parts = splitIntoParts(pages, 600);
    expect(parts.length).toBeGreaterThan(1);
    expect(new Set(parts.flat().map((p) => p.page)).size).toBe(12);
    for (const part of parts) expect(part.reduce((n, p) => n + estimateTokens(p.text) + 8, 0)).toBeLessThanOrEqual(600);
  });
});

describe("where cards come from", () => {
  const book = Array.from({ length: 300 }, (_, i) => ({ page: i + 1, text: i % 7 === 3 ? "Long page. ".repeat(200) : "Short page, with a line or two of text on it, and not much more." }));
  it("reads fuller pages from all over the file, inside the budget", () => {
    const read = pagesFor(book, 10, 1500);
    expect(read).toHaveLength(5);
    expect(read[0].page).toBeLessThan(60);
    expect(read[4].page).toBeGreaterThan(240);
    expect(read.every((p) => p.text.length > 1000 && p.text.endsWith("page."))).toBe(true);
    expect(read.reduce((n, p) => n + estimateTokens(p.text) + 8, 0)).toBeLessThanOrEqual(1500);
  });
  it("needs one request for ten", () => {
    expect([10, 20, 40].map((n) => requestsFor("cards", book, 8000, n))).toEqual([1, 2, 4]);
    expect(requestsFor("cards", book.slice(0, 4), 8000, 40)).toBe(2);
  });
  it("gives each request its own part of the file", async () => {
    const seen: number[][] = [];
    const ask: Ask = async ({ passages }) => {
      seen.push(passages.map((p) => p.page));
      return "";
    };
    await makeCards(40, { ...job(ask), pages: book }, () => {}).catch(() => {});
    const firsts = [seen[0][0], seen[2][0], seen[4][0], seen[6][0]]; // each one is tried twice
    expect(firsts.map((p) => Math.floor((p - 1) / 75))).toEqual([0, 1, 2, 3]);
  });
  it("skips a title page, unless there is nothing else", async () => {
    const seen: number[] = [];
    const ask: Ask = async ({ passages }) => (seen.push(...passages.map((p) => p.page)), "");
    const title = { page: 1, text: "Lecture 4: Mitochondria" };
    await makeCards(10, { ...job(ask), pages: [title, ...pages.slice(1, 3)] }, () => {}).catch(() => {});
    expect(new Set(seen)).toEqual(new Set([2, 3]));
    seen.length = 0;
    await makeCards(10, { ...job(ask), pages: [title] }, () => {}).catch(() => {});
    expect(new Set(seen)).toEqual(new Set([1]));
  });
});

describe("makeCards", () => {
  it("drops cards whose quote is not in the PDF, and repeats", async () => {
    const reply = ["```json", card(1), card(1), card(2, "the bridge span is 999 metres"), card(3), "```"].join("\n");
    const cards = await makeCards(10, job(async () => reply), () => {});
    expect(cards.map((c) => c.source.page)).toEqual([1, 3]);
  });
  it("shows items while the reply is still coming, and never changes one", async () => {
    const quizItem = (n: number) => JSON.stringify({ question: `Q${n}`, answer: "A", wrong: ["B", "C", "D"], page: n, quote: `the bridge span is ${n}00 metres` });
    const steps: string[][] = [];
    const ask: Ask = async (_request, onText) => {
      onText!(quizItem(1) + '\n{"question": "Q');
      onText!(`${quizItem(1)}\n${quizItem(2)}`);
      return `${quizItem(1)}\n${quizItem(2)}`;
    };
    const done = await makeQuiz(2, job(ask), (q) => steps.push(q.map((x) => x.question + x.options.join(""))));
    expect(steps.map((s) => s.length)).toEqual([1, 2]);
    expect(steps[1][0]).toBe(steps[0][0]);
    expect(done).toHaveLength(2);
  });
  it("tries once more after a useless reply", async () => {
    const ask = vi.fn<Ask>().mockResolvedValueOnce("Sure!").mockResolvedValue(card(1));
    expect(await makeCards(1, job(ask), () => {})).toHaveLength(1);
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it("says so when nothing survives", async () => {
    await expect(makeCards(5, job(async () => "Sorry, I can't."), () => {})).rejects.toThrow(/didn’t match/);
  });
  it("does not retry a rejected key", async () => {
    const ask = vi.fn<Ask>().mockRejectedValue(new AiError("key", "no"));
    await expect(makeCards(1, job(ask), () => {})).rejects.toThrow("no");
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("makeSummary", () => {
  it("summarizes parts, then combines them inside the budget", async () => {
    const sizes: number[] = [];
    const ask: Ask = async ({ messages }) => {
      sizes.push(estimateTokens(messages[1].content));
      return "- A point [[p1|the bridge span is 100 metres]]\n".repeat(8);
    };
    await makeSummary(job(ask, 600), () => {});
    expect(sizes.length).toBeGreaterThan(2);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(650);
    expect(sizes.at(-1)).toBeGreaterThan(50);
  });
});

describe("quiz and export", () => {
  it("shuffles, and still knows the right answer", () => {
    const q = toQuizQuestion({ question: "Q", answer: "A", wrong: ["B", "C", "D"], page: "p. 4", quote: "the bridge span is 400 metres" }, checker, () => 0)!;
    expect(q.options[0]).not.toBe("A");
    expect(q.options[q.correct]).toBe("A");
    expect(q.source.page).toBe(4);
  });
  it("rejects a question with repeated options", () => {
    expect(toQuizQuestion({ question: "Q", answer: "A", wrong: ["a", "C", "D"], page: 4, quote: "the bridge span is 400 metres" }, checker)).toBeNull();
  });
  it("reads items out of a cut-off reply", () => {
    expect(parseObjects(`Here you go: [${card(1)}, ${card(2)}, {"question": "How lo`)).toHaveLength(2);
  });
  it("escapes tabs and tags for Anki", () => {
    const source = checker.check(1, "the bridge span is 100 metres");
    const out = cardsToAnki([{ question: "a\tb", answer: "<b>x</b>", source }], "file.pdf");
    expect(out.split("\n")[2]).toBe("a b\t&lt;b>x&lt;/b><br><small>file.pdf, page 1</small>");
  });
});
