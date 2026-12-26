import { describe, expect, it } from "vitest";
import { PdfIndex, splitPage } from "./search";
import { estimateTokens } from "./text";

const filler = (n: number) => `Section ${n} covers routine matters of the committee and its regular meetings. `.repeat(30);
const pages = Array.from({ length: 60 }, (_, i) => ({ page: i + 1, text: filler(i + 1) }));
pages[41].text += "The refund window closes thirty days after delivery.";
const index = new PdfIndex(pages);

describe("PdfIndex", () => {
  it("finds the one page that answers", () => {
    expect(index.search("When does the refund window close?")[0].page).toBe(42);
  });
  it("matches other word forms", () => {
    expect(index.search("refunds")[0].page).toBe(42);
  });
  it("stays inside the budget and keeps reading order", () => {
    const { passages, whole } = index.contextFor("committee meetings refund", 2000);
    expect(whole).toBe(false);
    expect(passages.reduce((n, p) => n + estimateTokens(p.text), 0)).toBeLessThanOrEqual(2000);
    expect(passages.map((p) => p.page)).toEqual([...passages.map((p) => p.page)].sort((a, b) => a - b));
  });
  it("samples the whole file when no word matches", () => {
    const { passages } = index.contextFor("summarize", 4000);
    expect(passages[0].page).toBe(1);
    expect(passages.at(-1)!.page).toBeGreaterThan(50);
  });
  it("uses the last question to understand a short follow-up", () => {
    const { passages } = index.contextFor("and why?", 600, "When does the refund window close?");
    expect(passages.map((p) => p.page)).toContain(42);
  });
  it("sends a short PDF whole", () => {
    const small = new PdfIndex(pages.slice(0, 2));
    expect(small.contextFor("anything", 5000).whole).toBe(true);
  });
  it("searches Chinese text", () => {
    const zh = new PdfIndex([{ page: 1, text: "会议记录" }, { page: 2, text: "保修期为两年" }]);
    expect(zh.search("保修期多久")[0].page).toBe(2);
  });
});

describe("splitPage", () => {
  it("loses no text and keeps the page number", () => {
    const text = Array.from({ length: 900 }, (_, i) => `w${i}`).join(" ");
    const parts = splitPage({ page: 7, text });
    expect(parts.every((p) => p.page === 7 && p.text.length <= 1200)).toBe(true);
    for (let i = 0; i < 900; i++) expect(parts.some((p) => p.text.split(/\s+/).includes(`w${i}`))).toBe(true);
  });
  it("keeps numbers that stand alone on a line", () => {
    expect(splitPage({ page: 1, text: "Total due\n420\nThanks" })[0].text).toContain("420");
  });
});

// The home page tells this story, so it has to stay true.
describe("the hidden sentence", () => {
  const words = "river stone market letter winter engine garden signal copper harbor window council timber bridge record valley".split(" ");
  const hidden = "The lighthouse keeper was paid 412 pounds in the spring of 1873.";
  const book = Array.from({ length: 500 }, (_, p) => ({
    page: p + 1,
    text: Array.from({ length: 46 }, (_, l) =>
      p === 376 && l === 20 ? hidden : Array.from({ length: 12 }, (_, i) => words[(p * 7 + l * 5 + i * 3 + ((p * l) % 11)) % 16]).join(" ") + ".",
    ).join("\n"),
  }));

  it("finds page 377 of 500 and sends the AI one passage", () => {
    const { passages, whole } = new PdfIndex(book).contextFor("How much was the lighthouse keeper paid?", 3000);
    expect(whole).toBe(false);
    expect(passages).toHaveLength(1);
    expect(passages[0].page).toBe(377);
    expect(passages[0].text).toContain(hidden);
  });
});
