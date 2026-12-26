import { describe, expect, it } from "vitest";
import { boxesFor, type PdfPage } from "./pdf";

// "Hello big world" stored word by word, then a second printed line.
const page: PdfPage = {
  page: 1,
  text: "Hello big world\nagain",
  width: 200,
  height: 100,
  transform: [1, 0, 0, -1, 0, 100],
  pieces: [
    { start: 0, end: 5, x: 10, y: 80, width: 25, height: 10 },
    { start: 6, end: 9, x: 38, y: 80, width: 15, height: 10 },
    { start: 10, end: 15, x: 56, y: 80, width: 25, height: 10 },
    { start: 16, end: 21, x: 10, y: 65, width: 25, height: 10 },
  ],
};

describe("boxesFor", () => {
  it("makes one stroke per printed line", () => {
    const boxes = boxesFor(page, [{ start: 0, end: 21 }]);
    expect(boxes).toHaveLength(2);
    expect(boxes[0].left).toBeCloseTo(0.05);
    expect(boxes[0].width).toBeCloseTo((81 - 10) / 200);
    expect(boxes[1].top).toBeGreaterThan(boxes[0].top + boxes[0].height * 0.9);
  });
  it("starts in the middle of a word when the quote does", () => {
    const [box] = boxesFor(page, [{ start: 12, end: 15 }]);
    // In Helvetica the "wo" of "world" takes 53% of the word, which puts the "r" at 69.4.
    expect(Math.abs(box.left * 200 - 69.4)).toBeLessThan(0.5);
  });
  it("keeps two columns apart", () => {
    const columns = { ...page, pieces: [page.pieces[0], { ...page.pieces[1], x: 140 }] };
    expect(boxesFor(columns, [{ start: 0, end: 9 }])).toHaveLength(2);
  });
});
