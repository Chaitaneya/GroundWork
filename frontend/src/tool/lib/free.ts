// The free questions, summaries, decks and quizzes. Our Cloudflare Worker asks
// the AI for these, so the browser sends the page text there, never a prompt.

import { FREE_LIMITS } from "./limits";
import type { FreeRequest } from "./prompt";
import { readStream } from "./providers";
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

/** Call this once you have something to show for it. */
export const spendFree = () => setFreeLeft(freeLeft() - 1);

const ALSO_FREE = "Sign in for 50 a day, also free.";
export const USED_UP = `You’ve used today’s free questions. ${ALSO_FREE}`;

/** The free questions ran out or aren't available. The page answers this by
 *  offering to connect a key, so it is not shown as a failure. */
export class FreeUnavailable extends Error {}

export async function askFree(input: FreeRequest, onText: (soFar: string) => void, signal?: AbortSignal): Promise<string> {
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
    // No word from our Worker: Cloudflare stopped a flood before it got there.
    if (res.status === 429 && !body.code) throw new Error("Too many requests from your network at once. Wait ten seconds and try again.");
    if (body.code === "visitor_limit") setFreeLeft(0);
    if (body.code === "bad_request") throw new Error(input.kind === "ask" ? "That question didn’t go through. Try a shorter one." : "Those pages didn’t go through. Try fewer.");
    throw new FreeUnavailable(
      body.code === "visitor_limit"
        ? `The free questions for your network are gone for today. ${ALSO_FREE}` // it counts networks, and you may not have asked any
        : body.code === "day_limit"
          ? `Today’s free questions have run out for all visitors. ${ALSO_FREE}`
          : body.code === "busy"
            ? "The free questions are busy. Try again in a minute, or skip the line."
            : "Free questions aren’t switched on here.",
    );
  }
  const text = await readStream(res, onText);
  if (!text.trim()) throw new Error("The AI sent back an empty answer. This one didn’t count. Try again.");
  return text;
}
