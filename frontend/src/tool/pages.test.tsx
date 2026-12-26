import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PAGES } from "./pages";
import Site from "./Site";

describe.each(PAGES.map((p) => [p.path, p] as const))("%s", (_path, info) => {
  const root = document.createElement("div");
  root.innerHTML = renderToStaticMarkup(<Site info={info} />);

  it("fits in a search result", () => {
    expect(info.title.length).toBeLessThanOrEqual(60);
    expect(info.description.length).toBeGreaterThan(90);
    expect(info.description.length).toBeLessThanOrEqual(155);
  });
  it("works before any script has loaded", () => {
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector("h1")!.textContent).toBe(info.heading);
    if (!info.mode) return;
    expect(root.querySelector("label[for=pdf-file]")).not.toBeNull();
    expect([...root.querySelectorAll("nav[aria-label=Tools] a")].map((a) => a.getAttribute("href"))).toEqual(["/", "/pdf-summarizer", "/pdf-to-flashcards", "/pdf-to-quiz"]);
  });
  // The front page got crowded once. This keeps it to one job.
  it("stays short", () => {
    if (!info.mode) return;
    const words = root.textContent!.trim().split(/\s+/).length;
    expect(words).toBeLessThan(90);
    expect(new Set([...root.querySelectorAll(".sign")].map((s) => s.parentElement))).toHaveProperty("size", 3);
    expect(root.querySelectorAll("footer a")).toHaveLength(2);
  });
});
