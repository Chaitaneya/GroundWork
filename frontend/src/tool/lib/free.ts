// The free questions. Our Cloudflare Worker asks the AI for these, so the
// browser sends the question and the matching passages there.

import type { Passage } from "./search";
import { readStream } from "./providers";
import { FREE_LIMITS } from "./limits";
import { device } from "./store";

const NAME = "groundwork_free_used";
const today = () => new Date().toISOString().slice(0, 10);

export function freeLeft(): number {
  try {
    const saved = JSON.parse(device.getItem(NAME) ?? "null") as { day: string; used: number } | null;
    return Math.max(0, FREE_LIMITS.perBrowser - (saved?.day === today() ? saved.used : 0));
  } catch {
    return FREE_LIMITS.perBrowser;
  }
}

function setFreeLeft(left: number) {
  device.setItem(NAME, JSON.stringify({ day: today(), used: FREE_LIMITS.perBrowser - left }));
}

/** The free questions ran out or aren't available. The page answers this by
 *  offering to connect a key, so it is not shown as a failure. */
export class FreeUnavailable extends Error {}

export async function askFree(
  input: { question: string; passages: Passage[]; whole: boolean; pageCount: number },
  onText: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new Error("Couldn’t reach GroundWork. Check your connection and try again.");
  }
  // Hosts without the Worker answer with a web page or a 404.
  if (!res.ok || !res.headers.get("content-type")?.includes("text/event-stream")) {
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    if (body.code === "visitor_limit") setFreeLeft(0);
    if (body.code === "bad_request") throw new Error("That question didn’t go through. Try a shorter one.");
    throw new FreeUnavailable(
      body.code === "visitor_limit"
        ? "You’ve used today’s free questions."
        : body.code === "day_limit"
          ? "Today’s free questions have run out for all visitors."
          : body.code === "busy"
            ? "The free questions are busy. Try again in a minute, or skip the line."
            : "Free questions aren’t switched on here.",
    );
  }
  const text = await readStream(res, onText);
  if (!text.trim()) throw new Error("The AI sent back an empty answer. This one didn’t count. Try again.");
  setFreeLeft(freeLeft() - 1);
  return text;
}
