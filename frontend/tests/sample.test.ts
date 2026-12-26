// @vitest-environment node
import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, it } from "vitest";
import { reduce } from "../src/tool/lib/text";
import { EXCERPT, SCENES } from "../src/tool/content/SilentDemo";

it("shows the sample PDF as it is", async () => {
  const doc = await getDocument({ data: new Uint8Array(readFileSync("public/sample.pdf")), verbosity: 0 }).promise;
  const { items } = await (await doc.getPage(EXCERPT.page)).getTextContent();
  const page = items.map((i) => ("str" in i ? i.str + (i.hasEOL ? " " : "") : "")).join("");
  expect(reduce(page).text).toContain(reduce(EXCERPT.text).text);
});

it("marks a line that backs up each answer", () => {
  for (const { answer, line } of SCENES) {
    expect(EXCERPT.text).toContain(line);
    for (const [number] of answer.matchAll(/\d+/g)) expect(line).toContain(number);
  }
});
