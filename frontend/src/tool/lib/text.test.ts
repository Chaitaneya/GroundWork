import { describe, expect, it } from "vitest";
import { findQuote } from "./text";

const at = (page: string, quote: string) => findQuote(page, quote)?.map((r) => page.slice(r.start, r.end)) ?? null;

describe("findQuote", () => {
  it("finds a quote across line breaks, hyphenation and curly quotes", () => {
    const page = "The manage-\nment team agreed that “costs\nwill rise” in 2027.";
    expect(at(page, 'management team agreed that "costs will rise"')).toEqual(["manage-\nment team agreed that “costs\nwill rise"]);
  });
  it("sees through ligatures", () => {
    expect(at("An e\uFB03cient \uFB01x", "efficient fix")).toEqual(["e\uFB03cient \uFB01x"]);
  });
  it("rejects a changed number", () => {
    expect(at("Growth was 12.5% in May", "Growth was 125% in May")).toBeNull();
    expect(at("Growth was -4 points", "Growth was 4 points")).toBeNull();
    expect(at("Total 1,000 units", "Total 1,001 units")).toBeNull();
  });
  it("rejects a match inside a longer word or number", () => {
    expect(at("Order 1542", "54")).toBeNull();
    expect(at("The cathedral opened", "the cat")).toBeNull();
  });
  it("accepts a shortened quote only when the parts are in order", () => {
    const page = "Heat the oven to 230 degrees. Wait an hour. Bake for 40 minutes.";
    expect(at(page, "Heat the oven ... Bake for 40 minutes")).toEqual(["Heat the oven", "Bake for 40 minutes"]);
    expect(at(page, "Bake for 40 minutes ... Heat the oven")).toBeNull();
  });
  it("works in scripts without spaces and in Hindi", () => {
    expect(at("本保修期为自交付之日起两年。", "自交付之日起两年")).toEqual(["自交付之日起两年"]);
    expect(at("वारंटी दो साल तक चलती है।", "दो साल तक")).toEqual(["दो साल तक"]);
  });
  it("returns null for an empty quote", () => expect(at("text", " … ")).toBeNull());
});
