// The only server code the open tool needs. It does three things:
//   1. POST /api/ask   a free question, answered with our Groq key
//   2. /login, /dashboard, ...   the page shell of the study app
//   3. anything else   a real 404
// Pages, scripts and the PDF reader are static files and never reach this code.

import { FREE_LIMITS } from "../src/tool/lib/limits";
import { askMessages } from "../src/tool/lib/prompt";
import { APP_HEADERS, LIBRARY } from "./headers";
import { readQuestion, visitorId, type Question } from "./question";
import type { FreeQuota } from "./quota";

export { FreeQuota } from "./quota";

export interface Env {
  ASSETS: Fetcher;
  QUOTA: DurableObjectNamespace<FreeQuota>;
  GROQ_API_KEY?: string;
  /** Tests point this at a fake Groq. */
  GROQ_URL?: string;
}

const MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]; // the second one when the first is busy
const MAX_BODY = 60_000; // characters

const STUDY_APP = new RegExp(`^/(${LIBRARY.join("|")})(/|$)`);

const fail = (code: string, status: number) =>
  Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });

async function ask(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return fail("bad_request", 405);
  if (!env.GROQ_API_KEY) return fail("not_configured", 503);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail("bad_request", 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail("bad_request", 413);
  let question: Question | null = null;
  try {
    question = readQuestion(JSON.parse(raw));
  } catch {
    // not JSON
  }
  if (!question) return fail("bad_request", 400);

  const day = new Date().toISOString().slice(0, 10);
  // Cloudflare sets this header itself. A visitor can't fake it.
  const visitor = await visitorId(request.headers.get("cf-connecting-ip") ?? "local", day, env.GROQ_API_KEY);
  const quota = env.QUOTA.get(env.QUOTA.idFromName("free"));
  const verdict = await quota.take(day, visitor);
  if (verdict !== "ok") return fail(verdict, 429);

  const messages = askMessages(question);
  for (const model of MODELS) {
    let reply: Response;
    try {
      reply = await fetch(env.GROQ_URL ?? "https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true, temperature: 0.2, reasoning_effort: "low", max_completion_tokens: FREE_LIMITS.answerTokens }),
        signal: request.signal,
      });
    } catch (err) {
      // The visitor left before Groq answered. Groq may have spent the tokens
      // all the same, so the question stays counted.
      if (request.signal.aborted) return fail("gone", 499);
      console.error("groq unreachable", model, String(err));
      continue;
    }
    if (reply.ok && reply.body) {
      return new Response(reply.body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
    }
    console.warn("groq said no", model, reply.status);
    await reply.body?.cancel();
  }
  await quota.giveBack(day, visitor);
  return fail("busy", 503);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/ask") return ask(request, env);
    if (pathname.startsWith("/api/")) return fail("not_found", 404);

    const isApp = STUDY_APP.test(pathname);
    // The app shows its own "page doesn't exist" screen for the rest.
    const page = await env.ASSETS.fetch(new URL("/app", request.url));
    const headers = new Headers(page.headers);
    for (const [name, value] of Object.entries(APP_HEADERS)) headers.set(name, value);
    return new Response(page.body, { status: isApp ? 200 : 404, headers });
  },
} satisfies ExportedHandler<Env>;
