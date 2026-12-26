import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AnswerText from "./AnswerText";

const html = (raw: string) =>
  renderToStaticMarkup(<AnswerText raw={raw} checker={{ check: (page, quote) => ({ page, quote, ranges: [], found: quote !== "made up", exact: true }) }} onJump={() => {}} />);

describe("AnswerText", () => {
  it("prints links, images and tags from an AI as plain text", () => {
    const out = html('![x](https://evil.example/?q=1) [click](https://evil.example) <img src="https://evil.example"> <script>alert(1)</script>');
    expect(out).not.toMatch(/<(img|a|script)\b/);
  });
  it("carries on counting after a list inside a step", () => {
    const out = html("1. Mix\n2. Rise\n   - in the fridge\n   - on the counter\n3. Bake");
    expect(out).toMatch(/<ol start="1"/);
    expect(out).toMatch(/<ul[^>]*ml-5/);
    expect(out).toMatch(/<ol start="3"/);
  });
  it("survives our own marker characters coming from outside", () => {
    expect(html("a \uE0007\uE001 b [[p2|real words]]")).toContain("Page 2");
  });
  it("flags a quote that isn't in the PDF", () => {
    expect(html("x [[p2|made up]]")).toContain("not in your PDF");
  });
});
