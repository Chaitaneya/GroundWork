import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { articleFor } from "./guides";
import { GUIDES, PAGES, TOOLS, type PageInfo } from "./pages";
import Site from "./Site";

const draw = (info: PageInfo) => {
  const root = document.createElement("div");
  root.innerHTML = renderToStaticMarkup(<Site info={info} article={articleFor(info.path)} />);
  return root;
};
const words = (el: Element) => el.textContent!.trim().split(/\s+/).length;
const each = (list: PageInfo[]) => list.map((p) => [p.path, p] as const);

describe.each(each(PAGES))("%s", (_path, info) => {
  const root = draw(info);
  it("fits in a search result", () => {
    expect(info.title.length).toBeLessThanOrEqual(60);
    expect(info.description.length).toBeGreaterThan(90);
    expect(info.description.length).toBeLessThanOrEqual(155);
  });
  it("works before any script has loaded", () => {
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector("h1")!.textContent).toBe(info.heading);
    if (info.mode) expect(root.querySelector("label[for=pdf-file]")).not.toBeNull();
  });
  it("links only to pages that exist", () => {
    const paths = [...root.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")!);
    const known = [...PAGES.map((p) => p.path), "/sample.pdf"];
    expect(paths.filter((p) => !known.includes(p))).toEqual([]);
  });
});

// The front page got crowded once. This keeps it to one job.
describe.each(each(TOOLS))("the first screen at %s", (_path, info) => {
  const root = draw(info);
  it("has the four tools and stays short", () => {
    expect([...root.querySelectorAll("nav[aria-label=Tools] a")].map((a) => a.getAttribute("href"))).toEqual(["/", "/pdf-summarizer", "/pdf-to-flashcards", "/pdf-to-quiz"]);
    expect(words(root)).toBeLessThan(90);
    expect(new Set([...root.querySelectorAll(".sign")].map((s) => s.parentElement))).toHaveProperty("size", 3);
    expect(root.querySelectorAll("footer a")).toHaveLength(3);
  });
});

describe.each(each(GUIDES))("the guide at %s", (_path, info) => {
  const root = draw(info);
  const article = root.querySelector("article")!;
  it("answers one thing, takes your PDF, and has no signs", () => {
    expect(words(article)).toBeGreaterThan(120);
    expect(words(article)).toBeLessThan(420);
    expect(info.mode).toBeDefined();
    expect(root.querySelectorAll(".sign")).toHaveLength(0);
  });
  it("says when we checked the facts", () => {
    const day = new Date(`${info.checked}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    expect(article.textContent).toContain(day);
  });
  it("is on the list of guides", () => {
    expect(draw(PAGES.find((p) => p.path === "/guides")!).querySelector(`article a[href="${info.path}"]`)).not.toBeNull();
  });
});

it("no page is a copy of another", () => {
  for (const field of ["path", "title", "description", "heading", "line"] as const) expect(new Set(PAGES.map((p) => p[field])).size).toBe(PAGES.length);
});
