// Writes a small SQLite database from scratch. An Anki deck is a zip file with
// one inside. A real SQLite in the browser is a 600 KB download, and we only
// ever write a few rows once, so this does that and nothing else: tables, no
// indexes, no row longer than a page.
// The format: https://www.sqlite.org/fileformat2.html

export type Value = number | string;
export interface Table {
  name: string;
  sql: string;
  /** Rows in the order of their id. With an id, SQL expects the first column to be null. */
  rows: { id: number; values: (Value | null)[] }[];
}

const PAGE = 65_536; // the biggest there is, so a long card fits
const utf8 = new TextEncoder();

/** SQLite's own number format: seven bits a byte, the first ones first. */
function varint(n: number): number[] {
  const out = [n % 128];
  for (let rest = Math.floor(n / 128); rest > 0; rest = Math.floor(rest / 128)) out.unshift((rest % 128) + 128);
  return out;
}

const bigEndian = (n: number, bytes: number) => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigInt64(0, BigInt(n));
  return out.subarray(8 - bytes);
};

/** A row: a header that says what each value is, then the values. */
function record(values: (Value | null)[]): number[] {
  const kinds: number[] = [];
  const body: number[] = [];
  for (const v of values) {
    if (v === null) kinds.push(0);
    else if (typeof v === "string") {
      const bytes = utf8.encode(v);
      kinds.push(...varint(bytes.length * 2 + 13));
      for (const b of bytes) body.push(b);
    } else {
      kinds.push(6);
      body.push(...bigEndian(v, 8));
    }
  }
  // The header counts its own length, which can take one byte or two.
  const size = varint(kinds.length + 1).length === 1 ? kinds.length + 1 : kinds.length + 2;
  return [...varint(size), ...kinds, ...body];
}

/** Puts cells on a page: a directory at the front, the cells at the back. */
function fill(kind: 13 | 5, cells: number[][], offset: number, last = 0): Uint8Array {
  const page = new Uint8Array(PAGE);
  const head = kind === 13 ? 8 : 12;
  let end = PAGE;
  cells.forEach((cell, i) => {
    end -= cell.length;
    page.set(cell, end);
    page.set(bigEndian(end, 2), offset + head + i * 2);
  });
  page[offset] = kind;
  page.set(bigEndian(cells.length, 2), offset + 3);
  page.set(bigEndian(end, 2), offset + 5);
  if (kind === 5) page.set(bigEndian(last, 4), offset + 8);
  return page;
}

export function writeDatabase(tables: Table[]): Uint8Array {
  const pages: Uint8Array[] = [new Uint8Array(PAGE)]; // the first one lists the tables, so it comes last
  const add = (page: Uint8Array) => pages.push(page);

  const list = tables.map(({ name, sql, rows }, i) => {
    const leaves: { cells: number[][]; last: number }[] = [{ cells: [], last: 0 }];
    let used = 8;
    for (const { id, values } of rows) {
      const data = record(values);
      const cell = [...varint(data.length), ...varint(id), ...data];
      if (cell.length > PAGE - 64) throw new Error("A row is too long for this file.");
      if (used + cell.length + 2 > PAGE) {
        leaves.push({ cells: [], last: 0 });
        used = 8;
      }
      const leaf = leaves.at(-1)!;
      leaf.cells.push(cell);
      leaf.last = id;
      used += cell.length + 2;
    }
    const at = leaves.map(({ cells }) => add(fill(13, cells, 0)));
    // More than one page of rows needs a page that points to them.
    const root = at.length === 1 ? at[0] : add(fill(5, at.slice(0, -1).map((page, n) => [...bigEndian(page, 4), ...varint(leaves[n].last)]), 0, at.at(-1)));
    const row = record(["table", name, name, root, sql]);
    return [...varint(row.length), ...varint(i + 1), ...row];
  });

  const first = fill(13, list, 100);
  first.set(utf8.encode("SQLite format 3\0"));
  first.set([0, 1], 16); // the page size. 65,536 is too big for two bytes, so 1 stands for it
  first.set([1, 1, 0, 64, 32, 32], 18); // plain journal, and three fixed numbers
  first.set(bigEndian(1, 4), 24); // changed once
  first.set(bigEndian(pages.length, 4), 28);
  first.set(bigEndian(1, 4), 40); // the list of tables too
  first.set(bigEndian(4, 4), 44); // schema format
  first.set(bigEndian(1, 4), 56); // UTF-8
  first.set(bigEndian(1, 4), 92);
  first.set(bigEndian(3_045_000, 4), 96); // the SQLite version it's written for
  pages[0] = first;

  const file = new Uint8Array(pages.length * PAGE);
  pages.forEach((page, i) => file.set(page, i * PAGE));
  return file;
}
