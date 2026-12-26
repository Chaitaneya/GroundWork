import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuoteChecker } from "../lib/citations";
import { reduce } from "../lib/text";
import { PAGES } from ".";

const quotesIn = (raw: string) => [...raw.matchAll(/\[\[p(\d+)\|([^\]]*)\]\]/g)].map((m) => ({ page: Number(m[1]), quote: m[2] }));

/** Text with a gap wherever one element ends, as the eye reads it. */
function textOf(el: Element): string {
  const copy = document.createElement("div");
  copy.innerHTML = el.innerHTML.replace(/<[^>]+>/g, " ");
  return copy.textContent ?? "";
}

const rendered = PAGES.map((info) => {
  const root = document.createElement("div");
  root.innerHTML = renderToStaticMarkup(<>{info.sheets}</>);
  const sheets = [...root.querySelectorAll<HTMLElement>("[data-page]")];
  return { info, root, sheets, pages: sheets.map((el) => ({ page: Number(el.dataset.page), text: textOf(el) })) };
});

describe.each(rendered.map((r) => [r.info.path, r] as const))("%s", (_path, { info, root, sheets, pages }) => {
  const claims = [
    ...(info.asks ?? []).flatMap((a) => quotesIn(a.a)),
    ...quotesIn(info.summary ?? ""),
    ...(info.cards ?? []),
    ...(info.quiz ?? []),
  ];

  it("answers about itself with lines that are there", () => {
    expect(claims.length).toBeGreaterThan(2);
    const checker = new QuoteChecker(pages);
    for (const { page, quote } of claims) {
      // The page's own quote checker has to agree, word for word.
      expect(checker.check(page, quote), quote).toMatchObject({ found: true, exact: true, page });
      // And the line has to be one the page can mark.
      const groups = new Map<string, string>();
      sheets.find((s) => Number(s.dataset.page) === page)!.querySelectorAll<HTMLElement>("[data-line]").forEach((el) => {
        groups.set(el.dataset.line!, `${groups.get(el.dataset.line!) ?? ""} ${el.textContent}`);
      });
      expect([...groups.values()].some((t) => reduce(t).text.includes(reduce(quote).text)), `no line on p. ${page} for: ${quote}`).toBe(true);
    }
  });

  it("gives each question a first page link to jump to", () => {
    for (const a of info.asks ?? []) expect(quotesIn(a.a).length, a.q).toBeGreaterThan(0);
  });

  it("numbers its sheets in order, with one headline", () => {
    expect(pages.map((p) => p.page)).toEqual(pages.map((_, i) => i + 1));
    expect(root.querySelectorAll("h1")).toHaveLength(1);
  });

  it("fits in a search result", () => {
    expect(info.title.length).toBeLessThanOrEqual(60);
    expect(info.description.length).toBeGreaterThan(90);
    expect(info.description.length).toBeLessThanOrEqual(155);
  });

  it("reads as edited copy", () => {
    const all = `${root.textContent} ${info.title} ${info.description} ${(info.asks ?? []).map((a) => a.q + a.a).join(" ")}`;
    expect(all).not.toMatch(/—|--/);
    expect(all.match(/\w'\w/g)).toBeNull(); // straight apostrophes
  });
});

it("gives each page its own title, description and address", () => {
  for (const field of ["title", "description", "path"] as const) expect(new Set(PAGES.map((p) => p[field])).size).toBe(PAGES.length);
});

// The home page shows these three cases. They have to be what the tool does.
it("tags quotes the way the home page says it does", () => {
  const bread = new QuoteChecker([
    { page: 1, text: "Bread rises because yeast eats sugar." },
    { page: 2, text: "In a fridge at 4 degrees the same dough takes 12 to 18 hours, and the slow rise builds more flavour. Yeast dies at about 60 degrees, so never mix it with water that is too hot to touch." },
  ]);
  expect(bread.check(2, "Yeast dies at about 60 degrees")).toMatchObject({ page: 2, found: true, exact: true });
  expect(bread.check(2, "the slow rise builds more flavor")).toMatchObject({ page: 2, found: true, exact: false });
  expect(bread.check(2, "Yeast dies at about 80 degrees")).toMatchObject({ found: false });
});
