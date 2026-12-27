// The only server code the open tool needs. It does four things:
//   1. POST /api/ask   a free question, summary, deck or quiz, written by Gemma on
//      Cloudflare or by Groq
//   2. POST /api/count adds one to a daily total, such as "a quiz was made"
//   3. /login, /dashboard, ...   the page shell of the study app
//   4. anything else   a real 404
// Pages, scripts and the PDF reader are static files and never reach this code.

import { FREE_LIMITS } from "../src/tool/lib/limits";
import { freeMessages, type FreeRequest } from "../src/tool/lib/prompt";
import { firstToAnswer, Refusal, type Model } from "./answer";
import { APP_HEADERS, LIBRARY } from "./headers";
import { readRequest, readText } from "./question";
import type { FreeQuota } from "./quota";
import { addOne, isCounted } from "./totals";

export { FreeQuota } from "./quota";

export interface Env {
  ASSETS: Fetcher;
  QUOTA: DurableObjectNamespace<FreeQuota>;
  /** Cloudflare's own AI. It needs no key. */
  AI?: Ai;
  /** Optional. With it, Groq steps in when Gemma can't answer. */
  GROQ_API_KEY?: string;
  /** Tests point this at a fake Groq. */
  GROQ_URL?: string;
  /** A small table for the daily totals. */
  STATS?: D1Database;
}

const MAX_BODY = 200_000; // bytes. The longest summary has 34,000 characters, and Hindi takes three bytes for each

const STUDY_APP = new RegExp(`^/(${LIBRARY.join("|")})(/|$)`);

const fail = (code: string, status: number) =>
  Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });

/** Who can answer a free request, in the order we ask. */
function modelsFor(env: Env, request: FreeRequest): Model[] {
  const { answerTokens, itemTokens, thinkingTokens, passageChars } = FREE_LIMITS;
  const messages = freeMessages(request);
  const room = request.kind === "cards" || request.kind === "quiz" ? itemTokens : answerTokens;
  const long = request.passages.reduce((n, p) => n + p.text.length, 0) > passageChars;
  const list: Model[] = [];

  const { AI, GROQ_API_KEY, GROQ_URL = "https://api.groq.com/openai/v1/chat/completions" } = env;
  const gemma: Model | null = AI
    ? {
        name: "Gemma on Cloudflare",
        patience: 3_000, // it usually starts within half a second
        ask: async (signal) => {
          try {
            return await AI.run(
              "@cf/google/gemma-4-26b-a4b-it",
              { messages, stream: true, temperature: 0.2, max_completion_tokens: room, chat_template_kwargs: { enable_thinking: false } },
              { signal },
            );
          } catch (err) {
            // Error 3036: the account's free allowance for today is gone.
            throw new Refusal(String(err), /\b3036\b|daily free allocation/i.test(String(err)));
          }
        },
      }
    : null;
  if (gemma) list.push(gemma);

  if (GROQ_API_KEY && !long) {
    // Groq's free plan refuses more than 8,000 tokens a minute, so a long summary stays with Gemma.
    const groq = (model: string, patience: number, settings: object): Model => ({
      name: `${model} on Groq`,
      patience,
      ask: async (signal) => {
        const reply = await fetch(GROQ_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${GROQ_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages, stream: true, temperature: 0.2, ...settings }),
          signal,
        });
        if (reply.ok && reply.body) return reply.body;
        // Groq has limits per minute and per day, and its message names the one you hit.
        const usedUp = reply.status === 429 && /per day/i.test(await reply.text());
        throw new Refusal(`status ${reply.status}${usedUp ? ", used up for today" : ""}`, usedUp);
      },
    });
    const thinks = { reasoning_effort: "low", max_completion_tokens: room + thinkingTokens };
    list.push(
      groq("qwen/qwen3.8-27b", 4_000, { reasoning_effort: "none", max_completion_tokens: room }),
      groq("openai/gpt-oss-120b", 10_000, thinks),
      groq("openai/gpt-oss-20b", 10_000, thinks),
    );
  }

  // Now and then a request to Gemma gets stuck for half a minute, while a new
  // one starts at once. So Gemma gets a second try at the end.
  if (gemma) list.push({ ...gemma });
  // With nobody left to ask, waiting beats giving up.
  const last = list.at(-1);
  if (last) last.patience = 20_000;
  return list;
}

async function ask(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return fail("bad_request", 405);
  if (!env.AI && !env.GROQ_API_KEY) return fail("not_configured", 503);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail("bad_request", 403);

  const raw = await readText(request, MAX_BODY);
  if (raw === null) return fail("bad_request", 413);
  let wanted: FreeRequest | null = null;
  try {
    wanted = readRequest(JSON.parse(raw));
  } catch {
    // not JSON
  }
  if (!wanted) return fail("bad_request", 400);

  const day = new Date().toISOString().slice(0, 10);
  const quota = env.QUOTA.get(env.QUOTA.idFromName("free"));
  // Cloudflare sets this header itself. A visitor can't fake it.
  const { verdict, visitor } = await quota.take(day, request.headers.get("cf-connecting-ip") ?? "local");
  if (verdict !== "ok") return fail(verdict, 429);

  const answer = await firstToAnswer(modelsFor(env, wanted), request.signal);
  // The visitor left before the first word. The AI may have spent the tokens
  // all the same, so the question stays counted.
  if (answer === "gone") return fail("gone", 499);
  if (typeof answer === "string") {
    await quota.giveBack(day, visitor);
    return answer === "used_up" ? fail("day_limit", 429) : fail("busy", 503);
  }

  // Send what we already read, then the rest as it comes. Cloudflare moves these
  // bytes itself, so a long answer costs us no computing time.
  const { readable, writable } = new IdentityTransformStream();
  const send = async () => {
    const writer = writable.getWriter();
    for (const chunk of answer.seen) await writer.write(chunk);
    writer.releaseLock();
    await answer.rest.pipeTo(writable);
  };
  send().catch(() => {}); // the visitor closed the page
  return new Response(readable, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}

async function count(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== "POST") return fail("bad_request", 405);
  // Browsers name the page they're on, and only ours may count.
  if (request.headers.get("origin") !== new URL(request.url).origin) return fail("bad_request", 403);
  const word = await readText(request, 20);
  if (!word || !isCounted(word)) return fail("bad_request", 400);
  // Nobody has to wait for this, or notice when it fails.
  if (env.STATS) ctx.waitUntil(addOne(env.STATS, word).catch((err) => console.warn("not counted:", String(err))));
  return new Response(null, { status: 204 });
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/ask") return ask(request, env);
    if (pathname === "/api/count") return count(request, env, ctx);
    if (pathname.startsWith("/api/")) return fail("not_found", 404);

    const isApp = STUDY_APP.test(pathname);
    // The app shows its own "page doesn't exist" screen for the rest.
    const page = await env.ASSETS.fetch(new URL("/app", request.url));
    const headers = new Headers(page.headers);
    for (const [name, value] of Object.entries(APP_HEADERS)) headers.set(name, value);
    return new Response(page.body, { status: isApp ? 200 : 404, headers });
  },
} satisfies ExportedHandler<Env>;
