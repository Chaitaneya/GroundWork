// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ankiDeck } from "./anki";
import type { OutCard } from "./cards";

const card = (question: string, answer: string, page = 1, quote = "the exact words"): OutCard => ({ question, answer, quote, source: `Cell biology.pdf, page ${page}` });

/** Unzips a deck and opens its database with the real SQLite. */
async function open(cards: OutCard[], name = "Cell biology", now = 1_800_000_000_000) {
  const zip = Buffer.from(await (await ankiDeck(cards, name, now)).arrayBuffer());
  const files: Record<string, Buffer> = {};
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const [size, nameLength] = [zip.readUInt32LE(at + 18), zip.readUInt16LE(at + 26)];
    const body = zip.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    files[zip.toString("utf8", at + 30, at + 30 + nameLength)] = zip.readUInt16LE(at + 8) ? inflateRawSync(body) : body;
    at += 30 + nameLength + size;
  }
  expect(Object.keys(files)).toEqual(["collection.anki2", "media"]);
  const path = join(mkdtempSync(join(tmpdir(), "anki-")), "c.anki2");
  writeFileSync(path, files["collection.anki2"]);
  return new DatabaseSync(path, { readOnly: true });
}

describe("ankiDeck", () => {
  it("holds every card with its line and page", async () => {
    const db = await open([card("What makes ATP?", "The mitochondria", 4, "mitochondria make most of the ATP"), card("प्रकाश?", "日本語 😀", 9)]);
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
    const notes = db.prepare("SELECT id, flds FROM notes ORDER BY id").all() as { id: number; flds: string }[];
    expect(notes.map((n) => n.flds.split("\x1f"))).toEqual([
      ["What makes ATP?", "The mitochondria", "mitochondria make most of the ATP", "Cell biology.pdf, page 4"],
      ["प्रकाश?", "日本語 😀", "the exact words", "Cell biology.pdf, page 9"],
    ]);
    expect(db.prepare("SELECT nid, due, queue FROM cards ORDER BY id").all()).toMatchObject([{ nid: notes[0].id, due: 1, queue: 0 }, { nid: notes[1].id, due: 2, queue: 0 }]);
    const { decks, models } = db.prepare("SELECT decks, models FROM col").get() as { decks: string; models: string };
    expect(Object.values(JSON.parse(decks) as Record<string, { name: string }>).map((d) => d.name)).toEqual(["Default", "Cell biology"]);
    expect(models).toContain("{{Quote}}");
  });

  it("still opens when the cards need more than one page of the file", async () => {
    const db = await open(Array.from({ length: 200 }, (_, i) => card(`Question ${i}`, "प्रकाश ".repeat(60 + (i % 50)))));
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
    expect(db.prepare("SELECT count(*) n, count(DISTINCT id) ids FROM notes").get()).toEqual({ n: 200, ids: 200 });
    expect(db.prepare("SELECT flds FROM notes WHERE id = 1800000000150").get()).toMatchObject({ flds: expect.stringContaining("Question 150") as string });
  });

  it("gives the same card the same name, so a second import adds nothing", async () => {
    const guids = async (now: number) => (await open([card("Q", "A")], "x", now)).prepare("SELECT guid FROM notes").all();
    expect(await guids(1_800_000_000_000)).toEqual(await guids(1_900_000_000_000));
  });

  it("knows a card from your library after you edited it", async () => {
    const guid = async (c: OutCard) => (await open([c])).prepare("SELECT guid FROM notes").get();
    const mine = { question: "Q", answer: "A", quote: "", source: "", id: "7 2026-12-27" };
    expect(await guid({ ...mine, answer: "A better one" })).toEqual(await guid(mine));
    expect(await guid({ ...mine, id: "8 2026-12-27" })).not.toEqual(await guid(mine));
  });

  it("holds the longest card the library allows, with its line breaks", async () => {
    const db = await open([{ question: "क".repeat(5000), answer: "First line\n\n" + "ख".repeat(4980), quote: "", source: "" }]);
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
    const [question, answer] = (db.prepare("SELECT flds FROM notes").get() as { flds: string }).flds.split("\x1f");
    expect(question).toHaveLength(5000);
    expect(answer).toBe("First line<br>" + "ख".repeat(4980));
  });

  it("lets no text from a PDF give Anki orders", async () => {
    const db = await open([card("<img src=x onerror=alert(1)>", "[latex]\\input{secret}[/latex] [sound:x.mp3]")], "a::b");
    const { flds } = db.prepare("SELECT flds FROM notes").get() as { flds: string };
    expect(flds).not.toMatch(/<|\[latex\]|\[sound:/);
    expect((db.prepare("SELECT decks FROM col").get() as { decks: string }).decks).toContain('"a: b"');
  });
});
