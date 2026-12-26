// Checking a free question and counting who asked. Plain functions, so the
// tests run them without Cloudflare.

import { FREE_LIMITS } from "../src/tool/lib/limits";
import type { Passage } from "../src/tool/lib/search";

export interface Question {
  question: string;
  passages: Passage[];
  whole: boolean;
  pageCount: number;
}

/** Check and trim what the browser sent. The browser never sends a prompt, only
 *  a question and page text, so this can't be used as a free general chatbot
 *  with someone else's instructions. */
export function readQuestion(body: unknown): Question | null {
  const b = body as Partial<Question> | null;
  if (typeof b?.question !== "string" || !Array.isArray(b.passages)) return null;
  const question = b.question.trim();
  if (!question || question.length > FREE_LIMITS.questionChars) return null;
  const passages: Passage[] = [];
  let chars = 0;
  for (const p of b.passages.slice(0, FREE_LIMITS.passages) as unknown[]) {
    const { page, text } = (p ?? {}) as Partial<Passage>;
    if (!Number.isInteger(page) || typeof text !== "string") return null;
    chars += text.length;
    if (chars > FREE_LIMITS.passageChars) return null;
    passages.push({ page: page!, text });
  }
  if (!passages.length) return null;
  const pageCount = Number.isInteger(b.pageCount) ? b.pageCount! : passages.length;
  return { question, passages, whole: b.whole === true, pageCount };
}

/** A visitor is a scrambled network address that changes daily. We can count
 *  with it, but can't turn it back into an address or follow anyone for long. */
export async function visitorId(ip: string, day: string, secret: string): Promise<string> {
  // One home or phone gets a whole /64 of IPv6 addresses, so count the block.
  const network = ip.includes(":") ? expandV6(ip).slice(0, 4).join(":") : ip;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${day} ${network}`));
  return [...new Uint8Array(mac).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function expandV6(ip: string): string[] {
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(gap).fill("0"), ...right].map((g) => g.replace(/^0+(?=.)/, ""));
}
