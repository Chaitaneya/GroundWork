import { describe, expect, it } from "vitest";
import { backUp, parseAnswer, QuoteChecker } from "./citations";

const checker = new QuoteChecker([
  { page: 1, text: "Introduction to the agreement." },
  { page: 2, text: "The warranty is covered for a period of\ntwo years from delivery." },
]);
const sources = (raw: string) => parseAnswer(raw, checker).flatMap((s) => (s.type === "source" ? [s.source] : []));

describe("parseAnswer", () => {
  it("splits text and a checked source", () => {
    const parts = parseAnswer("It lasts two years [[p2|a period of two years]].", checker);
    expect(parts.map((p) => p.type)).toEqual(["text", "source", "text"]);
    expect(sources("x [[p2|a period of two years]]")[0]).toMatchObject({ page: 2, found: true });
  });
  it("corrects a wrong page number", () => {
    expect(sources("x [[p1|two years from delivery]]")[0]).toMatchObject({ page: 2, found: true });
  });
  it("flags words that are not in the PDF", () => {
    expect(sources("x [[p2|covered for five years]]")[0]).toMatchObject({ found: false });
  });
  it("keeps the exact sentences of a long quote with a slip in it", () => {
    const two = new QuoteChecker([{ page: 5, text: "The slow rise builds more flavour. Yeast dies at about 60 degrees." }]);
    const [part] = parseAnswer("x [[p5|The slow rise builds more flavor. Yeast dies at about 60 degrees.]]", two).slice(1);
    expect(part).toMatchObject({ source: { found: true, quote: "Yeast dies at about 60 degrees." } });
    const [wrong] = parseAnswer("x [[p5|The slow rise builds more flavor. Yeast dies at about 80 degrees.]]", two).slice(1);
    expect(wrong).toMatchObject({ source: { found: false } });
  });
  it("offers the closest line when a word was added, never when a number changed", () => {
    const bread = new QuoteChecker([{ page: 2, text: "Salt slows it down. Yeast dies at about 60 degrees, so never use water that is too hot. Rest it." }]);
    expect(bread.check(2, "Yeast dies at about 60 degrees Celsius")).toMatchObject({ found: true, exact: false, page: 2, quote: "Yeast dies at about 60 degrees" });
    expect(bread.check(2, "Yeast dies at about 60 degrees Celsius so never use hot water")).toMatchObject({ found: true, exact: false, page: 2 });
    expect(bread.check(2, "Yeast dies at about 80 degrees Celsius")).toMatchObject({ found: false });
    expect(bread.check(2, "Yeast is killed by cold winter storms")).toMatchObject({ found: false });
    const lease = new QuoteChecker([{ page: 1, text: "The tenant may not end the lease before two years have passed." }]);
    expect(lease.check(1, "the tenant may not end this lease before two years have passed")).toMatchObject({ exact: false, found: true });
    expect(lease.check(1, "the tenant may not end the lease before five years have passed")).toMatchObject({ found: false });
    expect(lease.check(1, "the tenant may end the lease before two years have passed")).toMatchObject({ found: false });
  });
  it("hides a marker until it closes", () => {
    expect(parseAnswer("It lasts [[p2|a peri", checker)).toEqual([{ type: "text", text: "It lasts " }]);
    expect(parseAnswer("It lasts [", checker)).toEqual([{ type: "text", text: "It lasts " }]);
  });
  it("shows the words when the sentence can't do without them", () => {
    const text = (raw: string) => parseAnswer(raw, checker).map((s) => (s.type === "text" ? s.text : `<p${s.source.page}>`)).join("");
    expect(text("After delivery, [[p2|the warranty is covered]].")).toBe("After delivery, the warranty is covered<p2>.");
    expect(text("There is a warranty that [[p2|is covered for a period of two years]].")).toBe("There is a warranty that is covered for a period of two years<p2>.");
    expect(text("The limits: [[p2|two years from delivery]]")).toBe("The limits: two years from delivery<p2>");
    // Complete sentences, and two sources for one claim, stay as they are.
    expect(text("It lasts two years [[p2|a period of two years]], [[p1|the agreement]] and [[p2|from delivery]].")).toBe("It lasts two years <p2>, <p1> and <p2>.");
    expect(text("The deposit, [[p2|~two years from delivery]]")).toBe("The deposit, <p2>");
  });
  it("keeps words that a model put in brackets without a page", () => {
    expect(parseAnswer("They [[cannot say]] if it lasts [[p2|two years]].", checker)[0]).toEqual({ type: "text", text: "They cannot say if it lasts " });
    expect(parseAnswer("It lasts two years [[p2]].", checker)).toEqual([{ type: "text", text: "It lasts two years." }]);
  });
  it("accepts the looser forms models write", () => {
    for (const m of ["[[p. 2|two years]]", "[[page 2 | two years]]", "[[2|“two years”]]", "【p2|two years】"]) {
      expect(sources(`x ${m}`)[0]).toMatchObject({ page: 2, found: true });
    }
  });
});

describe("backUp, for answers without quotes", () => {
  const pages = [
    { page: 2, text: "Yeast is a living fungus. Dough at 24 to 27 degrees Celsius doubles in about 90 minutes. Never use water that is too hot." },
    { page: 4, text: "Heat the oven to 230 degrees Celsius with an empty tray on the lowest rack. Bake for 15 minutes. Lower the heat to 210 degrees and bake for another 25 minutes. The loaf is done when the middle reads 96 degrees, or when the base sounds hollow as you knock on it." },
  ];
  const bread = new QuoteChecker(pages);
  const found = (answer: string) =>
    parseAnswer(backUp(answer, bread, pages).answer, bread).flatMap((s) => (s.type === "source" ? [`p${s.source.page} ${s.source.exact ? "exact" : "close"} ${s.source.quote.slice(0, 22)}`] : []));

  it("finds the line behind each step of a list", () => {
    expect(found("Steps:\n1. Let dough rise at 24-27°C: about 90 minutes.\n2. Preheat oven to 230°C with an empty tray on the lowest rack.\n3. Lower oven temperature to 210°C and bake for another 25 minutes.")).toEqual([
      "p2 close Dough at 24 to 27 degr",
      "p4 close Heat the oven to 230 d",
      "p4 close Lower the heat to 210 ",
    ]);
  });
  it("leaves out a heading or table rows stuck to the line", () => {
    const table = [{ page: 7, text: "Dough times\n4 degrees in a fridge 12 to 18 hours\n24 to 27 degrees about 90 minutes" }];
    expect(backUp("Rising takes about 90 minutes at 24 to 27 degrees.", new QuoteChecker(table), table).answer).toContain("[[p7|~24 to 27 degrees about 90 minutes]]");
  });
  it("won't back up a claim with a wrong number", () => {
    expect(found("Preheat the oven to 250 degrees Celsius with an empty tray on the lowest rack.")).toEqual([]);
  });
  it("won't back up a claim that says the opposite", () => {
    expect(found("Always use water that is too hot.")).toEqual([]);
    expect(found("Never heat the oven to 230 degrees Celsius with an empty tray on the lowest rack.")).toEqual([]);
  });
  it("finds nothing when the PDF says nothing", () => {
    expect(found("The full text does not provide information about who invented the oven.")).toEqual([]);
  });
  it("drops page numbers that came without words, and looks the line up", () => {
    const { answer } = backUp("- Bake for another 25 minutes at 210 degrees [[p4]].\n- Yeast is a living fungus [[p1, p2]]", bread, pages);
    expect(answer).not.toMatch(/\[\[p\d[^|]*\]\]/);
    expect(found("- Bake for another 25 minutes at 210 degrees [[p4]].")).toEqual(["p4 close Lower the heat to 210 "]);
    expect(parseAnswer("Yes [[p. 3]] and no [[page 12]].", bread)).toEqual([{ type: "text", text: "Yes and no." }]);
  });
  it("leaves an answer alone when the AI did quote", () => {
    const raw = "It takes 90 minutes [[p2|doubles in about 90 minutes]]. Heat the oven to 230 degrees Celsius with an empty tray.";
    expect(backUp(raw, bread, pages)).toEqual({ answer: raw, ours: false });
  });
});
