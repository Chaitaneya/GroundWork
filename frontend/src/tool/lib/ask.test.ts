import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, groupsOf, shortName, steppedIn, type Wait } from "./ask";
import { chat, connectTo, explain, freeLeftToday, inTime, listModels, providerById, type Connection } from "./providers";

type Sent = { model: string; models?: string[]; reasoning?: unknown };
type Reply = (sent: Sent) => Response | Promise<Response>;

const sse = (...events: object[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
const says = (content: string, model?: string) => sse({ model, choices: [{ delta: { content } }] });
const no = (status: number, error: object, headers = {}) => new Response(JSON.stringify({ error }), { status, headers });
/** What Groq really sends. */
const groqSays = (model: string, per: string, wait: string) =>
  no(429, { message: `Rate limit reached for model \`${model}\` in organization \`org_x\` service tier \`on_demand\` on tokens per ${per}: Limit 8000, Used 6120, Requested 5530. Please try again in ${wait}. Need more tokens? Upgrade today.`, code: "rate_limit_exceeded" });
const upstreamFull = () => no(429, { message: "Provider returned error", code: 429, metadata: { raw: "z-ai/glm-5.3:free is temporarily rate-limited upstream. Please retry shortly.", error_type: "rate_limit_exceeded" } });

let asked: Sent[] = [];
function company(reply: Reply) {
  asked = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(init.body as string) as Sent;
    asked.push(sent);
    return reply(sent);
  }));
}

let keys = 0;
/** A new key each time, so one test's limits don't rest another test's models. */
const groq = (): Connection => ({ provider: "groq", key: `gsk_${++keys}`, model: "qwen/qwen3.8-27b", backups: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] });
const openrouter = (): Connection => ({
  provider: "openrouter",
  key: `sk-or-${++keys}`,
  model: "google/gemma-4-26b-a4b-it:free",
  backups: ["google/gemma-4-31b-it:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3.5-lightning:free"],
  effort: { "z-ai/glm-5.3:free": "low", "nvidia/nemotron-3.5-lightning:free": "none" },
});
const quick = { maxTokens: 100 };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("when one model is at its limit", () => {
  it("asks the next one at once, and says who answered", async () => {
    const conn = groq();
    company(({ model }) => (model.includes("qwen") ? groqSays(model, "minute (TPM)", "19.8s") : says("Two years")));
    const answered: string[] = [];
    expect(await ask(conn, [], { ...quick, onModel: (m) => answered.push(m) })).toBe("Two years");
    expect(asked.map((a) => a.model)).toEqual(["qwen/qwen3.8-27b", "openai/gpt-oss-120b"]);
    expect(answered).toEqual(["openai/gpt-oss-120b"]);
    // The next question doesn't run into the same wall...
    await ask(conn, [], quick);
    expect(asked.at(-1)!.model).toBe("openai/gpt-oss-120b");
    expect(asked).toHaveLength(3);
    // ...and your own model is back when its time is up.
    vi.advanceTimersByTime(20_000);
    company(() => says("ok"));
    await ask(conn, [], quick);
    expect(asked[0].model).toBe("qwen/qwen3.8-27b");
  });

  it("waits for the first one back when all are at their limit", async () => {
    let open = false;
    company(({ model }) => (open ? says("Here") : groqSays(model, "minute (TPM)", model.endsWith("-20b") ? "7.5s" : "31s")));
    const waits: (Wait | null)[] = [];
    const answer = ask(groq(), [], { ...quick, onWait: (w) => waits.push(w) });
    await vi.advanceTimersByTimeAsync(5000);
    expect(waits).toHaveLength(1);
    expect(waits[0]!.why).toBe("limit");
    expect((waits[0]!.until - Date.now()) / 1000).toBeCloseTo(2.5, 1);
    open = true;
    await vi.advanceTimersByTimeAsync(4000);
    expect(await answer).toBe("Here");
    expect(asked.at(-1)!.model).toBe("openai/gpt-oss-20b");
    expect(waits.at(-1)).toBeNull();
  });

  it("doesn't make you wait for tomorrow", async () => {
    company(({ model }) => groqSays(model, "day (TPD)", "5h12m3.5s"));
    await expect(ask(groq(), [], quick)).rejects.toThrow("You’ve used up Groq’s free limit for today. You can ask again in about 5 hours.");
    expect(asked).toHaveLength(3);
  });

  it("stops waiting when you press Stop", async () => {
    company(({ model }) => groqSays(model, "minute (TPM)", "30s"));
    const stop = new AbortController();
    const answer = ask(groq(), [], { ...quick, signal: stop.signal });
    const failed = expect(answer).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(1000);
    stop.abort();
    await failed;
    expect(asked).toHaveLength(3);
  });

  it("never switches away from a model you pay for", async () => {
    let tries = 0;
    company(() => (++tries === 1 ? no(429, { message: "Rate limit reached for gpt-5-mini on requests per min. Please try again in 1.2s." }) : says("ok")));
    const answer = ask({ provider: "openai", key: `sk-${++keys}`, model: "gpt-5-mini", backups: [] }, [], quick);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await answer).toBe("ok");
    expect(asked.map((a) => a.model)).toEqual(["gpt-5-mini", "gpt-5-mini"]);
  });
});

describe("OpenRouter", () => {
  it("gets backups that think alike in one request", async () => {
    expect(groupsOf(openrouter())).toEqual([
      ["google/gemma-4-26b-a4b-it:free", "google/gemma-4-31b-it:free"],
      ["z-ai/glm-5.3:free"],
      ["nvidia/nemotron-3.5-lightning:free"],
    ]);
    company(({ models }) => (models ? upstreamFull() : says("ok", "z-ai/glm-5.3-20260901:free")));
    const answered: string[] = [];
    await ask(openrouter(), [], { ...quick, onModel: (m) => answered.push(m) });
    expect(asked[0]).toMatchObject({ model: "google/gemma-4-26b-a4b-it:free", models: ["google/gemma-4-26b-a4b-it:free", "google/gemma-4-31b-it:free"] });
    expect(asked[0].reasoning).toBeUndefined();
    expect(asked[1]).toMatchObject({ model: "z-ai/glm-5.3:free", reasoning: { effort: "low" } });
    expect(steppedIn(openrouter(), answered[0])).toBe(true);
    expect(steppedIn({ ...openrouter(), model: "z-ai/glm-5.3:free" }, answered[0])).toBe(false);
  });

  it("stops at your daily limit, because other models share it", async () => {
    const reset = String(Date.now() + 7 * 3600_000);
    company(() => no(429, { message: "Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day", code: 429 }, { "x-ratelimit-reset": reset }));
    await expect(ask(openrouter(), [], quick)).rejects.toThrow("You’ve used up OpenRouter’s free limit for today. You can ask again in about 7 hours.");
    expect(asked).toHaveLength(1);
  });

  it("tries full models once more, then says it isn't your fault", async () => {
    company(upstreamFull);
    const waits: (Wait | null)[] = [];
    const answer = ask(openrouter(), [], { ...quick, onWait: (w) => waits.push(w) });
    const failed = expect(answer).rejects.toThrow(/The free models on OpenRouter are full right now\. That’s on their side, not your limit\./);
    await vi.advanceTimersByTimeAsync(40_000);
    await failed;
    expect(waits.map((w) => w?.why)).toEqual(["busy", undefined]);
    expect(asked.length).toBeLessThanOrEqual(6);
  });

  it("asks one by one when a backup has been retired", async () => {
    company(({ model, models }) => (models ? no(400, { message: "google/gemma-4-31b-it:free is not a valid model ID", code: 400 }) : says("ok", model)));
    expect(await ask(openrouter(), [], quick)).toBe("ok");
    expect(asked.map((a) => a.models?.length ?? 1)).toEqual([2, 1]);
    expect(asked[1].model).toBe("google/gemma-4-26b-a4b-it:free");
  });

  it("moves on when a model reports trouble before its first word", async () => {
    company(({ models }) => (models ? sse({ error: { code: 502, message: "Provider disconnected" }, choices: [{ delta: { content: "" }, finish_reason: "error" }] }) : says("ok")));
    expect(await ask(openrouter(), [], quick)).toBe("ok");
    expect(asked).toHaveLength(2);
  });

  it("hangs up on a model that goes silent", async () => {
    let hungUp = false;
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
      const sent = JSON.parse(init.body as string) as Sent;
      if (!sent.models) return Promise.resolve(says("ok"));
      return new Promise((_, reject) => init.signal!.addEventListener("abort", () => ((hungUp = true), reject(new DOMException("Aborted", "AbortError")))));
    }));
    const answer = ask(openrouter(), [{ role: "user", content: "x".repeat(1200) }], quick);
    await vi.advanceTimersByTimeAsync(20_050);
    expect(hungUp).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(await answer).toBe("ok");
    expect(hungUp).toBe(true);
  });

  it("tells how many free requests are left today", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { free_model_daily_requests: { used: 12, limit: 50, remaining: 38 } } }))));
    expect(await freeLeftToday(openrouter())).toEqual({ left: 38, of: 50 });
    expect(await freeLeftToday(groq())).toBeNull();
    expect(await freeLeftToday({ ...openrouter(), model: "anthropic/claude" })).toBeNull();
  });
});

describe("connecting", () => {
  it("prefers models that answer straight away, and keeps free ones as backup", async () => {
    const thinks = (mandatory: boolean, supported_efforts?: string[]) => ({ mandatory, default_enabled: true, supported_efforts });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [
      { id: "z-ai/glm-5.3:free", reasoning: thinks(true, ["max", "high", "low"]) },
      { id: "anthropic/claude" },
      { id: "google/gemma-4-26b-a4b-it:free", reasoning: { mandatory: false, default_enabled: false } },
      { id: "nvidia/nemotron-3.5-lightning:free", reasoning: { mandatory: false } },
      { id: "other/always-thinks:free", reasoning: { mandatory: true } },
    ] }))));
    const models = await listModels("openrouter", "sk-or-x");
    expect(connectTo("openrouter", "k", models)).toEqual({
      provider: "openrouter",
      key: "k",
      model: "google/gemma-4-26b-a4b-it:free",
      backups: ["z-ai/glm-5.3:free", "nvidia/nemotron-3.5-lightning:free", "other/always-thinks:free"],
      effort: { "z-ai/glm-5.3:free": "low", "nvidia/nemotron-3.5-lightning:free": "none" },
    });
    expect(connectTo("openrouter", "k", models, "anthropic/claude").backups).toEqual([]);
    expect(connectTo("openai", "k", [{ id: "gpt-5-mini" }, { id: "gpt-5-nano" }]).backups).toEqual([]);
  });
});

describe("explain", () => {
  const kind = (id: Connection["provider"], status: number, error: object | string) => explain(providerById(id), status, JSON.stringify({ error })).kind;
  it("tells the reasons apart", () => {
    expect(kind("gemini", 400, { message: "Please pass a valid API key", status: "INVALID_ARGUMENT" })).toBe("key");
    expect(kind("openai", 401, { message: "Incorrect API key provided: not-a-re**-key." })).toBe("key");
    expect(kind("openai", 429, { message: "You exceeded your current quota, please check your plan and billing details.", code: "insufficient_quota" })).toBe("credit");
    expect(kind("xai", 403, "Your newly created team doesn't have any credits yet.")).toBe("credit");
    // A safety filter says no with the same code. That isn't the key's fault.
    expect(kind("openrouter", 403, "This model requires moderation. Your input was flagged for violence.")).toBe("other");
    expect(kind("gemini", 403, "Your API key was reported as leaked. Please use another API key.")).toBe("key");
    expect(kind("deepseek", 402, { message: "Insufficient Balance" })).toBe("credit");
    expect(kind("groq", 413, { message: "Request too large for model `x` on tokens per minute (TPM): Limit 8000, Requested 9412" })).toBe("size");
    expect(kind("groq", 400, { message: "The model `x` has been decommissioned and is no longer supported." })).toBe("gone");
    expect(kind("openrouter", 404, { message: "No endpoints found for x:free." })).toBe("gone");
    expect(kind("gemini", 503, { message: "The model is overloaded. Please try again later." })).toBe("busy");
    expect(kind("groq", 400, { message: "'temperature' must be a number" })).toBe("other");
  });
  it("sees a Gemini model that isn't in the free plan as used up for today", () => {
    const error = explain(providerById("gemini"), 429, JSON.stringify([{ error: { message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-x\nPlease retry in 41.2s." } }]));
    expect(error).toMatchObject({ kind: "limit", today: true });
  });
  it("points to the privacy setting when it blocks free models", () => {
    expect(explain(providerById("openrouter"), 404, JSON.stringify({ error: { message: "No endpoints found matching your data policy (Free model publication)." } })).message).toMatch(/openrouter\.ai\/settings\/privacy/);
  });
  it("says times the way people do", () => {
    expect([12.2, 89, 200, 5000, 25_000].map(inTime)).toEqual(["in 13 seconds", "in 89 seconds", "in 3 minutes", "in 83 minutes", "in about 7 hours"]);
  });
});

it("keeps a key error as it is, with no second try", async () => {
  company(() => no(401, { message: "Invalid API Key" }));
  await expect(ask(groq(), [], quick)).rejects.toMatchObject({ kind: "key" });
  expect(asked).toHaveLength(1);
});

it("turns thinking down where each company allows it", async () => {
  company(() => says("ok"));
  const sent = async (provider: Connection["provider"], model: string) => (await chat({ provider, key: "k", model }, [], quick), asked.at(-1));
  expect(await sent("deepseek", "deepseek-flash")).toMatchObject({ thinking: { type: "disabled" } });
  expect(await sent("gemini", "gemini-flash-latest")).toMatchObject({ reasoning_effort: "low" });
  expect(await sent("gemini", "gemma-4-26b")).not.toHaveProperty("reasoning_effort");
  expect(await sent("openai", "gpt-5-mini")).not.toHaveProperty("reasoning_effort");
});

it("shortens a model's name", () => expect(shortName("google/gemma-4-31b-it:free")).toBe("gemma-4-31b-it"));
