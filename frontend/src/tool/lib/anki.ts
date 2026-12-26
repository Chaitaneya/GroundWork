// Flashcards as an Anki deck (.apkg), which is a zip with a small SQLite
// database inside. Double-click it and the cards are in Anki, each with the
// line from the PDF that proves it. We write Anki's oldest format, because
// every version on every device still opens it.

import type { OutCard } from "./cards";
import { writeDatabase, type Table } from "./sqlite";
import { zip } from "./zip";

/** Never change this number. It lets all your GroundWork decks share one note type. */
const NOTE_TYPE = 1_766_707_200_000;
const FIELDS = ["Question", "Answer", "Quote", "Source"];

const FRONT = `<div class="question">{{Question}}</div>`;
const BACK = `{{FrontSide}}
<hr id="answer">
<div class="answer">{{Answer}}</div>
{{#Quote}}<div class="quote"><span>{{Quote}}</span></div>{{/Quote}}
{{#Source}}<div class="source">{{Source}}</div>{{/Source}}`;
const CSS = `.card { font: 20px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; text-align: center; color: #12141a; background: #fff; }
.question { font-weight: 600; }
.quote { max-width: 34em; margin: 1.6em auto 0; font: 16px/1.7 Georgia, serif; }
.quote span { padding: 0.1em 0.2em; color: #12141a; background: #ffe97a; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.source { margin-top: 0.5em; font-size: 14px; color: #5d6474; }
.card.nightMode, .nightMode .card { color: #f3f5fa; background: #14171e; }
.nightMode .source { color: #979eaf; }
`;

// Anki reads fields as HTML, and [latex] or [sound:...] as orders. A PDF doesn't get to give those.
const field = (s: string) =>
  s.replace(/\s+/g, " ").trim().slice(0, 5000).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\[/g, "&#91;");
/** Keeps the line breaks of a card somebody wrote by hand. */
const lines = (s: string) => s.split("\n").map(field).filter(Boolean).join("<br>");

const table = (name: string, columns: string) => ({
  name,
  sql: `CREATE TABLE ${name} (${columns
    .split(" ")
    .map((c) => (c === "id" ? "id integer PRIMARY KEY" : `${c.replace("$", "")} ${c.endsWith("$") ? "text" : "integer"} NOT NULL`))
    .join(", ")})`,
});

/** The number Anki uses to spot a card it already has. */
async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text)));
}

export async function ankiDeck(cards: OutCard[], name: string, now = Date.now()): Promise<Blob> {
  const seconds = Math.floor(now / 1000);
  const deck = name.replace(/::+/g, ": ").replace(/["\s]+/g, " ").trim() || "GroundWork";

  const notes: Table["rows"] = [];
  const waiting: Table["rows"] = [];
  for (const [i, card] of cards.entries()) {
    const fields = [lines(card.question), lines(card.answer), field(card.quote), field(card.source)];
    // The same card exported twice stays one card in Anki.
    const id = btoa(String.fromCharCode(...(await digest(card.id ?? fields.join("\n"))).slice(0, 9)));
    const [a, b, c, d] = await digest(fields[0]);
    const sum = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
    notes.push({ id: now + i, values: [null, id, NOTE_TYPE, seconds, -1, "", fields.join("\x1f"), fields[0], sum, 0, ""] });
    // New cards, in this order.
    waiting.push({ id: now + i, values: [null, now + i, now, 0, seconds, -1, 0, 0, i + 1, 0, 0, 0, 0, 0, 0, 0, 0, ""] });
  }

  const noteType = {
    id: NOTE_TYPE, name: "GroundWork", type: 0, mod: seconds, usn: -1, sortf: 0, did: now, tags: [], vers: [], css: CSS,
    latexPre: "\\documentclass[12pt]{article}\n\\begin{document}\n", latexPost: "\\end{document}",
    flds: FIELDS.map((name, ord) => ({ name, ord, font: "Arial", size: 20, media: [], rtl: false, sticky: false })),
    tmpls: [{ name: "Card 1", ord: 0, qfmt: FRONT, afmt: BACK, bqfmt: "", bafmt: "", did: null }],
    req: [[0, "all", [0]]],
  };
  const today = { newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] };
  const aDeck = (id: number, name: string) => ({ id, name, mod: seconds, usn: -1, desc: "", dyn: 0, collapsed: false, conf: 1, extendNew: 0, extendRev: 0, ...today });
  const options = {
    id: 1, name: "Default", mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true,
    new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 },
    rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 },
  };
  const settings = { nextPos: cards.length + 1, estTimes: true, activeDecks: [1], sortType: "noteFld", timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newSpread: 0, dueCounts: true, curModel: String(NOTE_TYPE), collapseTime: 1200 };
  const json = [settings, { [NOTE_TYPE]: noteType }, { 1: aDeck(1, "Default"), [now]: aDeck(now, deck) }, { 1: options }, {}].map((x) => JSON.stringify(x));

  const database = writeDatabase([
    { ...table("col", "id crt mod scm ver dty usn ls conf$ models$ decks$ dconf$ tags$"), rows: [{ id: 1, values: [null, seconds, now, now, 11, 0, 0, 0, ...json] }] },
    { ...table("notes", "id guid$ mid mod usn tags$ flds$ sfld csum flags data$"), rows: notes },
    { ...table("cards", "id nid did ord mod usn type queue due ivl factor reps lapses left odue odid flags data$"), rows: waiting },
    { ...table("revlog", "id cid usn ease ivl lastIvl factor time type"), rows: [] },
    { ...table("graves", "usn oid type"), rows: [] },
  ]);
  return zip([
    { name: "collection.anki2", data: database as Uint8Array<ArrayBuffer> },
    { name: "media", data: new TextEncoder().encode("{}") },
  ]);
}
