// Matching a model's quote against the text of a PDF page.
//
// PDF text is messy: words break across lines, ligatures hide letters, dashes
// come in six kinds. So both sides are reduced to letters and digits before
// comparing. Signs that change a number (12.5, -4, 30%) are kept, otherwise
// "12.5" and "125" would count as the same quote.

export interface Reduced {
  text: string;
  /** map[i] = where reduced character i came from in the original string */
  map: number[];
}

const WORD = /[\p{L}\p{N}\p{M}]/u;
const DIGIT = /\p{N}/u;
/** Scripts written without spaces: a neighbouring letter there is no sign of
 *  a longer word. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const continuesWord = (char: string) => WORD.test(char) && !UNSPACED.test(char);
const DASH = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]/;

export function reduce(source: string): Reduced {
  let text = "";
  const map: number[] = [];
  let i = 0;
  while (i < source.length) {
    const char = String.fromCodePoint(source.codePointAt(i)!);
    const next = source[i + char.length] ?? "";
    const prev = source[i - 1] ?? "";
    let keep = "";
    if (WORD.test(char)) keep = char.normalize("NFKC").toLowerCase();
    else if (DASH.test(char) && DIGIT.test(next)) keep = "-";
    else if ((char === "." || char === ",") && DIGIT.test(prev) && DIGIT.test(next)) keep = char;
    else if (char === "%" && DIGIT.test(prev)) keep = "%";
    for (const c of keep) {
      text += c;
      for (let k = 0; k < c.length; k++) map.push(i);
    }
    i += char.length;
  }
  return { text, map };
}

export interface Range {
  start: number;
  end: number;
}

function findPart(page: string, reduced: Reduced, part: string, from: number): { range: Range; next: number } | null {
  const needle = reduce(part).text;
  if (!needle) return null;
  let at = reduced.text.indexOf(needle, from);
  while (at !== -1) {
    const start = reduced.map[at];
    const last = reduced.map[at + needle.length - 1];
    const end = last + String.fromCodePoint(page.codePointAt(last)!).length;
    // Whole words only: "5" must not match inside "15".
    if (!continuesWord(page[start - 1] ?? "") && !continuesWord(page[end] ?? "")) {
      return { range: { start, end }, next: at + needle.length };
    }
    at = reduced.text.indexOf(needle, at + 1);
  }
  return null;
}

/** Where a quote sits on a page, or null if the page doesn't contain it.
 *  A quote shortened with "..." must match piece by piece, in order. */
export function findQuote(page: string, quote: string, reduced: Reduced = reduce(page)): Range[] | null {
  const parts = quote.split(/\s*(?:\.{3,}|…|\[\.\.\.\])\s*/).filter((p) => reduce(p).text);
  if (parts.length === 0) return null;
  const ranges: Range[] = [];
  let from = 0;
  for (const part of parts) {
    const hit = findPart(page, reduced, part, from);
    if (!hit) return null;
    ranges.push(hit.range);
    from = hit.next;
  }
  return ranges;
}

/** Rough token count. English runs near four characters a token; other
 *  scripts need far more tokens per character. */
export function estimateTokens(text: string): number {
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return Math.ceil(ascii / 4 + (text.length - ascii) * 0.8);
}
