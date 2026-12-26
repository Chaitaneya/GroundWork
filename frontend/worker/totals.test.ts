// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { addOne, isCounted } from "./totals";

/** Cloudflare's database is SQLite, so the real one can stand in for it. */
function database() {
  const real = new DatabaseSync(":memory:");
  const db = {
    prepare: (sql: string) => {
      let values: string[] = [];
      const self = {
        bind: (...v: string[]) => ((values = v), self),
        run: async () => real.prepare(sql).run(...values),
      };
      return self;
    },
  } as unknown as D1Database;
  return { db, rows: () => real.prepare("SELECT day, what, n FROM totals ORDER BY day, what").all().map((r) => Object.values(r).join(" ")) };
}

describe("daily totals", () => {
  it("adds up per day and per word, and makes its table on the first one", async () => {
    const { db, rows } = database();
    for (const what of ["cards", "cards", "ask"] as const) await addOne(db, what, "2026-12-27");
    await addOne(db, "cards", "2026-12-28");
    expect(rows()).toEqual(["2026-12-27 ask 1", "2026-12-27 cards 2", "2026-12-28 cards 1"]);
  });
  it("knows only its own words", () => {
    expect(isCounted("cards")).toBe(true);
    for (const word of ["", "Cards", "my secret notes.pdf", "constructor", "cards; DROP TABLE totals"]) expect(isCounted(word)).toBe(false);
  });
});
