import { afterEach, describe, expect, it, vi } from "vitest";
import { chat, credit, CUT_NOTE, detectProvider, listModels, providerById, type Connection } from "./providers";

const conn: Connection = { provider: "groq", key: "gsk_test", model: "openai/gpt-oss-120b" };
const stream = (chunks: string[]) =>
  new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); } }), {
    headers: { "content-type": "text/event-stream" },
  });
const reply = (body: unknown, status: number, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const mock = (...replies: Response[]) => {
  const fn = vi.fn();
  replies.forEach((r) => fn.mockResolvedValueOnce(r));
  vi.stubGlobal("fetch", fn);
  return fn;
};
afterEach(() => vi.unstubAllGlobals());

describe("chat", () => {
  it("joins a stream even when events are cut in half", async () => {
    mock(stream(['data: {"choices":[{"delta":{"content":"Two "}}]}\n\nda', 'ta: {"choices":[{"delta":{"content":"years"}}]}\n\ndata: [DONE]\n\n']));
    const seen: string[] = [];
    expect(await chat(conn, [], { maxTokens: 10, onText: (t) => seen.push(t) })).toBe("Two years");
    expect(seen).toEqual(["Two ", "Two years"]);
  });
  it("says when an answer was cut short, and drops the half-written source", async () => {
    const event = (content: string, finish_reason: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
    mock(stream([event("- Rent is 24,500 [[p2|The rent is 24,500]]\n- The deposit "), event("is [[p2|paid a dep"), event("", "length")]));
    expect(await chat(conn, [], { maxTokens: 10 })).toBe(`- Rent is 24,500 [[p2|The rent is 24,500]]\n- The deposit is\n\n${CUT_NOTE}`);
    mock(stream([event("Done."), event("", "stop")]));
    expect(await chat(conn, [], { maxTokens: 10 })).toBe("Done.");
  });
  it("explains an answer that broke off, and leaves Stop alone", async () => {
    const breaks = (err: Error) => {
      const pieces = ['data: {"choices":[{"delta":{"content":"Half"}}]}\n\n'];
      return new Response(new ReadableStream({ pull(c) { const p = pieces.pop(); if (p) c.enqueue(new TextEncoder().encode(p)); else c.error(err); } }));
    };
    const seen: string[] = [];
    mock(breaks(new TypeError("network error")));
    await expect(chat(conn, [], { maxTokens: 10, onText: (t) => seen.push(t) })).rejects.toThrow("The answer broke off halfway. Try again.");
    expect(seen).toEqual(["Half"]);
    mock(breaks(new DOMException("Cancelled", "AbortError")));
    await expect(chat(conn, [], { maxTokens: 10 })).rejects.toMatchObject({ name: "AbortError" });
  });
  it("explains a blank answer from a model that only thought", async () => {
    mock(stream(['data: {"choices":[{"delta":{"reasoning":"The user wants"}}]}\n\n', 'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n']));
    await expect(chat(conn, [], { maxTokens: 10 })).rejects.toThrow(/spent its whole answer on thinking/);
  });
  it("keeps thinking short on Groq, and off where it can be off", async () => {
    const sent = async (model: string) => {
      const fn = mock(stream(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n']));
      await chat({ ...conn, model }, [], { maxTokens: 2500 });
      return JSON.parse(fn.mock.calls[0][1].body as string) as Record<string, unknown>;
    };
    expect(await sent("openai/gpt-oss-120b")).toMatchObject({ reasoning_effort: "low", max_completion_tokens: 2500 });
    expect(await sent("qwen/qwen3.8-27b")).toMatchObject({ reasoning_effort: "none" });
  });
  it("fits pages, answer and rules into Groq's 8,000 tokens a minute", () => {
    const { budget, room } = providerById("groq");
    // Our count of page tokens can be a tenth too low. The rules take about 350.
    expect(budget * 1.1 + room! + 350).toBeLessThan(8000);
  });
  it("sends the key only to the chosen company", async () => {
    const fn = mock(stream(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n']));
    await chat(conn, [], { maxTokens: 10 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toBe("https://api.groq.com/openai/v1/chat/completions");
  });
  it("explains a bad key, a limit and an oversized request", async () => {
    mock(reply({ error: { message: "Invalid API Key" } }, 401));
    await expect(chat(conn, [], { maxTokens: 1 })).rejects.toMatchObject({ kind: "key" });
    mock(reply({ error: { message: "Rate limit. Please try again in 12.4s" } }, 429));
    await expect(chat(conn, [], { maxTokens: 1 })).rejects.toMatchObject({ kind: "limit", retryAfter: 12.4 });
    mock(reply({ error: { message: "Request too large for model" } }, 413));
    await expect(chat(conn, [], { maxTokens: 1 })).rejects.toMatchObject({ kind: "size" });
  });
  it("reads Gemini's error shape, which is a list", async () => {
    mock(reply([{ error: { message: "API key not valid." } }], 400));
    await expect(chat({ ...conn, provider: "gemini" }, [], { maxTokens: 1 })).rejects.toMatchObject({ kind: "key" });
  });
});

describe("keys and models", () => {
  it("spots the company from the key", () => {
    expect(detectProvider(" gsk_abc")).toBe("groq");
    expect(detectProvider("sk-or-v1-abc")).toBe("openrouter");
    expect(detectProvider("AIzaabc")).toBe("gemini");
    expect(detectProvider("sk-abc")).toBeNull();
  });
  it("puts a free model first on OpenRouter and drops non-chat models", async () => {
    mock(reply({ data: {} }, 200), reply({ data: [{ id: "a/paid" }, { id: "x/embed-1" }, { id: "b/small:free", context_length: 8000 }, { id: "c/big:free", context_length: 200000 }] }, 200));
    expect((await listModels("openrouter", "sk-or-x")).map((m) => m.id)).toEqual(["c/big:free", "a/paid"]);
  });
  it("hides models that browse the web by themselves", async () => {
    mock(reply({ data: ["groq/compound", "groq/compound-mini", "perplexity/sonar-pro", "gpt-5-search-api", "o3-deep-research", "x/chat:online", "openrouter/auto", "openai/gpt-oss-120b"].map((id) => ({ id })) }, 200));
    expect((await listModels("groq", "gsk_x")).map((m) => m.id)).toEqual(["openai/gpt-oss-120b"]);
  });
});

describe("credit", () => {
  it("names the site to OpenRouter, and to nobody else", () => {
    expect(credit("openrouter", "https://example.com")).toMatchObject({ "HTTP-Referer": "https://example.com", "X-OpenRouter-Title": "GroundWork" });
    expect(credit("openrouter", undefined)).toEqual({});
    expect(credit("groq", "https://example.com")).toEqual({});
  });
});
