import { describe, expect, it } from "vitest";
import { boxesFor, type PdfPage, silentPages } from "./pdf";

// "Hello big world" stored word by word, then a second printed line.
const page: PdfPage = {
  page: 1,
  text: "Hello big world\nagain",
  width: 200,
  height: 100,
  transform: [1, 0, 0, -1, 0, 100],
  pieces: [
    { start: 0, end: 5, x: 10, y: 80, width: 25, height: 10, along: [1, 0] },
    { start: 6, end: 9, x: 38, y: 80, width: 15, height: 10, along: [1, 0] },
    { start: 10, end: 15, x: 56, y: 80, width: 25, height: 10, along: [1, 0] },
    { start: 16, end: 21, x: 10, y: 65, width: 25, height: 10, along: [1, 0] },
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

describe("boxesFor on a page stored sideways", () => {
  // Landscape, saved as an upright page with a note to turn it a quarter to the right.
  const turned: PdfPage = {
    page: 1,
    text: "Hello",
    width: 200,
    height: 100,
    transform: [0, 1, 1, 0, 0, 0],
    pieces: [{ start: 0, end: 5, x: 30, y: 20, width: 50, height: 10, along: [0, 1] }],
  };
  it("puts the stroke on the words, lying flat", () => {
    const [box] = boxesFor(turned, [{ start: 0, end: 5 }]);
    expect(box.left * 200).toBeCloseTo(20);
    expect(box.width * 200).toBeCloseTo(50);
    // The letters stand on the line at 30 and rise towards 20.
    expect(box.top * 100).toBeCloseTo(30 - 9.2);
    expect(box.height * 100).toBeCloseTo(11.6);
  });
});

describe("silentPages", () => {
  const stamp = "Scanned by CamScanner";
  const numbered = (text: string, i: number) => ({ page: i + 1, text });
  const page = (n: number) => `Chapter ${n} is about the mill and the people who worked there.\n${stamp}`;

  it("doesn't count a stamp as text", () => {
    expect(silentPages([page(1), page(2), stamp, stamp, stamp, page(6)].map(numbered))).toEqual([3, 4, 5]);
  });
  it("sees through a long footer that every page shares", () => {
    const footer = "This document is available on a sharing site, downloaded by somebody";
    expect(silentPages([footer, footer, footer, footer].map(numbered))).toHaveLength(4);
  });
  it("knows that a few Chinese characters say a lot", () => {
    expect(silentPages([{ page: 1, text: "磨坊的历史\n磨坊于1874年开业，1961年关闭。" }])).toEqual([]);
  });
  it("leaves a normal document alone", () => {
    expect(silentPages([page(1), page(2), page(3), page(4)].map(numbered))).toEqual([]);
    expect(silentPages([{ page: 1, text: "A one-page letter about the opening hours of the mill." }])).toEqual([]);
  });
});
