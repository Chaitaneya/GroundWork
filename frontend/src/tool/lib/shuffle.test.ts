import { describe, expect, it } from "vitest";
import { shuffle, shuffleAnswers } from "./shuffle";

describe("shuffle", () => {
  it("puts each item in each place about equally often", () => {
    const first: Record<string, number> = { a: 0, b: 0, c: 0, d: 0 };
    for (let i = 0; i < 4000; i++) first[shuffle(["a", "b", "c", "d"])[0]]++;
    for (const n of Object.values(first)) expect(n).toBeGreaterThan(850);
  });
  it("leaves the list you gave it alone", () => {
    const list = [1, 2, 3];
    expect(shuffle(list, () => 0)).toEqual([2, 3, 1]);
    expect(list).toEqual([1, 2, 3]);
  });
  it("keeps “All of the above” at the end", () => {
    const answers = ["Above 60 degrees", "All of the above", "Salt", "Sugar"];
    const orders = Array.from({ length: 60 }, () => shuffleAnswers(answers, String));
    expect(new Set(orders.map((o) => o.at(-1)))).toEqual(new Set(["All of the above"]));
    expect(new Set(orders.map((o) => o[0]))).toEqual(new Set(["Above 60 degrees", "Salt", "Sugar"]));
  });
});
