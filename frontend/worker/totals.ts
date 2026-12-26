// Daily totals, so we can see if people use the tool. A row is a day, a word and
// a number: "2026-12-27, cards, 14". It can't say who it was or what they read.

import { COUNTED, type Counted } from "../src/tool/lib/limits";

export const isCounted = (word: string): word is Counted => (COUNTED as readonly string[]).includes(word);

export async function addOne(db: D1Database, what: Counted, day = new Date().toISOString().slice(0, 10)): Promise<void> {
  const add = () => db.prepare("INSERT INTO totals VALUES (?1, ?2, 1) ON CONFLICT (day, what) DO UPDATE SET n = n + 1").bind(day, what).run();
  try {
    await add();
  } catch (err) {
    // The very first one finds no table yet.
    if (!/no such table/i.test(String(err))) throw err;
    await db.prepare("CREATE TABLE IF NOT EXISTS totals (day TEXT, what TEXT, n INTEGER, PRIMARY KEY (day, what))").run();
    await add();
  }
}
