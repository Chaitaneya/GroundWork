// The AI companies a visitor can bring a key from. All of them accept the
// OpenAI chat format straight from a web page, so one code path serves all.

import type { ChatMessage } from "./prompt";

export type ProviderId = "openrouter" | "groq" | "gemini" | "openai" | "deepseek" | "xai" | "ollama";

export interface Provider {
  id: ProviderId;
  name: string;
  base: string;
  /** Where you create a key. */
  keyUrl: string;
  prefix?: string;
  free?: string;
  /** Page text to send per request, in tokens. Free plans cap this hard, and
   *  on paid keys a smaller number keeps the visitor's bill small. */
  budget: number;
  /** The most tokens one answer may use, thinking included. Only set where the
   *  plan counts tokens per minute, so budget and room have to fit together. */
  room?: number;
  maxTokensField: "max_tokens" | "max_completion_tokens";
  /** Model names to pick first, best first. Models that answer straight away
   *  beat smarter ones that think for a minute first. */
  prefer: RegExp[];
  /** The models its free plan covers. Only these step in for each other, so
   *  you never pay for a model you didn't pick. */
  freeModels?: RegExp;
}

const PROVIDER_LIST: Provider[] = [
  {
    id: "groq",
    name: "Groq",
    base: "https://api.groq.com/openai/v1",
    keyUrl: "https://console.groq.com/keys",
    prefix: "gsk_",
    free: "Free plan, no card. Reads a few pages per question.",
    budget: 4500,
    room: 2500,
    maxTokensField: "max_completion_tokens",
    prefer: [/qwen/, /gpt-oss-120b/, /gpt-oss-20b/],
    freeModels: /qwen|gpt-oss/,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
    prefix: "sk-or-",
    free: "Free models, 50 requests a day. Reads long PDFs in one go.",
    budget: 100_000,
    maxTokensField: "max_tokens",
    prefer: [/gemma.*26b.*:free/, /gemma.*:free/, /z-ai\/glm.*:free/, /nemotron.*:free/, /:free$/],
    freeModels: /:free$/,
  },
  {
    id: "gemini",
    name: "Google Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyUrl: "https://aistudio.google.com/apikey",
    prefix: "AIza",
    free: "Free plan. Google may use free-plan text to improve its models.",
    budget: 60_000,
    maxTokensField: "max_tokens",
    prefer: [/^gemini-flash-latest$/, /flash-lite/, /flash/],
    freeModels: /^gemini.*flash/,
  },
  {
    id: "openai",
    name: "OpenAI",
    base: "https://api.openai.com/v1",
    keyUrl: "https://platform.openai.com/api-keys",
    budget: 24_000,
    maxTokensField: "max_completion_tokens",
    prefer: [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+-nano$/, /^gpt-/],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    base: "https://api.deepseek.com",
    keyUrl: "https://platform.deepseek.com/api_keys",
    budget: 60_000,
    maxTokensField: "max_tokens",
    prefer: [/flash/, /chat/],
  },
  {
    id: "xai",
    name: "Grok (xAI)",
    base: "https://api.x.ai/v1",
    keyUrl: "https://console.x.ai",
    prefix: "xai-",
    budget: 24_000,
    maxTokensField: "max_completion_tokens",
    prefer: [/fast/, /mini/, /^grok/],
  },
];

/** A model on your own computer. Only offered when you run GroundWork locally,
 *  because a public site can't reach it. */
const OLLAMA: Provider = {
  id: "ollama",
  name: "Ollama (this computer)",
  base: "http://localhost:11434/v1",
  keyUrl: "https://ollama.com/download",
  free: "Runs on your machine. No key, nothing leaves it.",
  budget: 3000,
  maxTokensField: "max_tokens",
  prefer: [/./],
};

export function providers(): Provider[] {
  const local = typeof location !== "undefined" && ["localhost", "127.0.0.1"].includes(location.hostname);
  return local ? [...PROVIDER_LIST, OLLAMA] : PROVIDER_LIST;
}

export function providerById(id: ProviderId): Provider {
  return id === "ollama" ? OLLAMA : PROVIDER_LIST.find((p) => p.id === id)!;
}

/** Spot the company from the shape of the key. "sk-..." is shared by OpenAI
 *  and DeepSeek, so that one returns null and the visitor chooses. */
export function detectProvider(key: string): ProviderId | null {
  return PROVIDER_LIST.find((p) => p.prefix && key.trim().startsWith(p.prefix))?.id ?? null;
}

export interface Connection {
  provider: ProviderId;
  key: string;
  model: string;
  /** Free models that step in when this one is full, best first. */
  backups?: string[];
  /** What OpenRouter wants to hear so these models don't think for long. */
  effort?: Record<string, string>;
}

export interface Model {
  id: string;
  effort?: string;
}

/** Connect to one of these models, with free ones as backup if it is free. */
export function connectTo(id: ProviderId, key: string, models: Model[], model = models[0].id): Connection {
  const { freeModels } = providerById(id);
  const backups = freeModels?.test(model) ? models.map((m) => m.id).filter((m) => m !== model && freeModels.test(m)).slice(0, 5) : [];
  const effort = Object.fromEntries(models.flatMap((m) => (m.effort && [model, ...backups].includes(m.id) ? [[m.id, m.effort]] : [])));
  return { provider: id, key, model, backups, effort };
}

/**
 * Why an AI company said no:
 *   limit    you've used up your plan, for a minute or for today
 *   busy     the model is full, down or silent, whatever your plan
 *   gone     the company doesn't offer this model any more
 */
export class AiError extends Error {
  kind: "key" | "limit" | "busy" | "gone" | "credit" | "size" | "network" | "other";
  /** Seconds to wait before trying again, when the company said so. */
  retryAfter?: number;
  /** Used up until tomorrow. */
  today?: boolean;
  /** The limit is on your whole account, so another model won't help. */
  account?: boolean;
  constructor(kind: AiError["kind"], message: string, more: Pick<AiError, "retryAfter" | "today" | "account"> = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, more);
  }
}

function headersFor(key: string): HeadersInit {
  return key ? { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
}

/** OpenRouter lists the apps that use it, with a link. This tells it who asks.
 *  Only the real site says so, or test copies would get a page of their own. */
export function credit(id: ProviderId, site = import.meta.env.SITE_URL as string | undefined): Record<string, string> {
  if (id !== "openrouter" || !site) return {};
  return { "HTTP-Referer": site, "X-OpenRouter-Title": "GroundWork", "X-OpenRouter-Categories": "education,research" };
}

/** Finds "try again in 7m12.5s" or "retry in 35.9s", in seconds. Most companies
 *  hide the header that says this from web pages. */
function waitIn(text: string): number | undefined {
  const said = /(?:try again|retry) in ((?:[\d.]+\s*(?:ms|h|m|s)\s*)+)/i.exec(text)?.[1];
  if (!said) return undefined;
  const unit = { h: 3600, m: 60, s: 1, ms: 0.001 };
  let seconds = 0;
  for (const [, n, u] of said.matchAll(/([\d.]+)\s*(ms|h|m|s)/gi)) seconds += Number(n) * unit[u.toLowerCase() as keyof typeof unit];
  return seconds || undefined;
}

export function inTime(seconds: number): string {
  if (seconds < 90) return `in ${Math.ceil(seconds)} seconds`;
  if (seconds < 5400) return `in ${Math.round(seconds / 60)} minutes`;
  return `in about ${Math.round(seconds / 3600)} hours`;
}

/** Turn a company's refusal into one of the kinds above, and a sentence that
 *  says whose limit it is. */
export function explain(provider: Provider, status: number, raw: string, headers?: Headers): AiError {
  const { name } = provider;
  let detail = "";
  try {
    const parsed: unknown = JSON.parse(raw);
    const body = (Array.isArray(parsed) ? parsed[0] : parsed) as { error?: { message?: string } | string };
    detail = typeof body.error === "string" ? body.error : (body.error?.message ?? "");
  } catch {
    // no JSON in the reply; the status code has to do
  }
  if (status === 402 || /insufficient.(quota|balance|credits)|have any credits|openrouter_key_limit/i.test(raw)) {
    return new AiError("credit", `This ${name} account has no credit left.`);
  }
  // A 403 often has nothing to do with the key: a safety filter, or a country
  // the company doesn't serve. The key stays.
  if (status === 403 && !/api.?key|permission/i.test(detail)) {
    return new AiError(
      "other",
      /flagged|moderation/i.test(raw)
        ? "The AI’s safety filter turned this text down. Ask in another way, or pick another model."
        : `${name} refused this request.${detail ? ` It said: ${detail.slice(0, 200)}` : ""}`,
    );
  }
  if (status === 401 || status === 403 || /\b(valid|invalid|incorrect) api key|api key (not valid|expired)/i.test(detail)) {
    // A sign-in with OpenRouter lasts 30 days.
    return new AiError("key", provider.id === "openrouter" ? "Your OpenRouter sign-in has ended. Sign in again." : `${name} didn’t accept this key. Check it or make a new one.`);
  }
  if (status === 413 || /too large|context.?length|maximum context|too many tokens/i.test(raw)) {
    return new AiError("size", `That was too much text for this ${name} model in one go.`);
  }
  if (/data policy/i.test(detail)) {
    return new AiError("gone", "Your privacy settings on OpenRouter block its free models. Change them at openrouter.ai/settings/privacy, or pick another model.");
  }
  if (status === 404 || (status < 500 && /model.{0,90}(not found|not exist|decommissioned|no longer|not available)|not a valid model/i.test(detail))) {
    return new AiError("gone", `${name} doesn’t offer this model any more. Pick another one.`);
  }

  const reset = (Number(headers?.get("x-ratelimit-reset")) - Date.now()) / 1000; // only OpenRouter sends this
  const wait = Number(headers?.get("retry-after")) || (reset > 0 ? reset : undefined) || waitIn(detail);
  // OpenRouter passes on "full" from the companies behind it with the same code.
  const theirs = provider.id === "openrouter" && !/free-models-per|openrouter_/i.test(raw);
  if (status === 429 && !theirs) {
    const today = /per.?day|\b[RT]PD\b|limit: 0\b/i.test(raw);
    const plan = provider.free ? "free limit" : "limit";
    return new AiError(
      "limit",
      today
        ? `You’ve used up ${name}’s ${plan} for today. ${wait ? `You can ask again ${inTime(wait)}.` : "You can ask again tomorrow."}`
        : `You’ve reached ${name}’s ${plan} for now. You can ask again ${wait ? inTime(wait) : "in a minute"}.`,
      { retryAfter: wait, today, account: provider.id === "openrouter" },
    );
  }
  if (status === 429 || status === 408 || status >= 500 || /overloaded|over capacity/i.test(raw)) return full(provider, wait);
  return new AiError("other", `${name} had a problem (${status}).${detail ? ` It said: ${detail.slice(0, 200)}` : ""}`);
}

const full = ({ name, freeModels }: Provider, retryAfter?: number) =>
  new AiError("busy", `${freeModels ? `The free models on ${name} are` : `${name} is`} full right now. That’s on their side, not your limit. Try again in a minute${freeModels ? ", or pick another model" : ""}.`, { retryAfter });

const refusal = async (res: Response, provider: Provider) => explain(provider, res.status, await res.text().catch(() => ""), res.headers);

interface ListedModel {
  id: string;
  context_length?: number;
  architecture?: { output_modalities?: string[] };
  /** How this model thinks. Only OpenRouter says. */
  reasoning?: { mandatory?: boolean; default_enabled?: boolean; supported_efforts?: string[] | null } | null;
}

/** The setting that gets an answer soonest. Some models think at full power
 *  unless you ask them not to, and leave no room for the answer. */
function quickest({ reasoning }: ListedModel): string | undefined {
  if (!reasoning || reasoning.default_enabled === false) return undefined;
  if (!reasoning.mandatory) return "none";
  return reasoning.supported_efforts?.includes("low") ? "low" : undefined;
}

const NOT_CHAT = /embed|whisper|tts|audio|image|vision-preview|guard|moderation|realtime|transcribe|dall|imagen|veo|sora|orpheus|safeguard|rerank|codex|computer-use|live/i;
/** Models that open web pages on their own. A hostile PDF could tell one to
 *  visit an address made of your text, and our page can't stop their server. */
const BROWSES = /compound|sonar|search|research|:online|^openrouter\//i; // openrouter/auto may pick any of them

/** Ask the company which models this key can use. Doubles as the key check. */
export async function listModels(id: ProviderId, key: string): Promise<Model[]> {
  const provider = providerById(id);
  try {
    if (id === "openrouter") {
      // OpenRouter's model list is public, so check the key separately.
      const check = await fetch(`${provider.base}/key`, { headers: headersFor(key) });
      if (!check.ok) throw await refusal(check, provider);
    }
    const res = await fetch(`${provider.base}/models`, { headers: headersFor(key) });
    if (!res.ok) throw await refusal(res, provider);
    const body = (await res.json()) as { data?: ListedModel[] };
    const usable = (body.data ?? [])
      .filter((m) => !m.architecture?.output_modalities || m.architecture.output_modalities.includes("text"))
      .filter((m) => !m.context_length || m.context_length >= 32_000)
      .map((m): Model => ({ id: m.id.replace(/^models\//, ""), effort: quickest(m) }))
      .filter(({ id }) => !NOT_CHAT.test(id) && !BROWSES.test(id) && !id.startsWith("~"));
    return usable.sort((a, b) => rank(provider, a.id) - rank(provider, b.id) || b.id.localeCompare(a.id, "en", { numeric: true }));
  } catch (err) {
    if (err instanceof AiError) throw err;
    throw new AiError("network", `Couldn’t reach ${provider.name}. Check your connection and try again.`);
  }
}

/** How many free questions OpenRouter still gives this account today. The other
 *  companies don't tell a web page. */
export async function freeLeftToday({ provider, key, model }: Connection): Promise<{ left: number; of: number } | null> {
  if (provider !== "openrouter" || !model.endsWith(":free")) return null;
  try {
    const res = await fetch(`${providerById(provider).base}/key`, { headers: headersFor(key) });
    const today = ((await res.json()) as { data?: { free_model_daily_requests?: { remaining: number; limit: number } } }).data?.free_model_daily_requests;
    return today && today.limit > 0 ? { left: Math.max(0, today.remaining), of: today.limit } : null;
  } catch {
    return null; // nice to know, never worth an error
  }
}

function rank(provider: Provider, model: string): number {
  const i = provider.prefer.findIndex((p) => p.test(model));
  return i === -1 ? provider.prefer.length : i;
}

export const CUT_NOTE = "(The answer got too long and stops here.)";

/** A reply that hit its length limit. Without a note, half a list looks whole. */
function cutShort(text: string): string {
  if (!text.trim()) {
    throw new AiError("other", "The AI spent its whole answer on thinking and wrote nothing. Ask for something smaller, or pick another model.");
  }
  return `${text.replace(/\[\[(?:(?!\]\])[\s\S])*$/, "").trimEnd()}\n\n${CUT_NOTE}`;
}

interface StreamEvent {
  model?: string;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string; code?: number | string };
}

/** Read a server-sent-events reply, handing over the full text so far. */
export async function readStream(res: Response, onText: (soFar: string) => void, onEvent?: (event: StreamEvent) => void): Promise<string> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const brokeOff = () => new AiError("network", "The answer broke off halfway. Try again.");
  let buffer = "";
  let text = "";
  let cut = false;
  for (;;) {
    const { done, value } = await reader.read().catch((err: Error) => {
      throw err.name === "AbortError" ? err : brokeOff();
    });
    if (value) buffer += value;
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data || data === "[DONE]") continue;
      let event: StreamEvent;
      try {
        event = JSON.parse(data) as StreamEvent;
      } catch {
        continue;
      }
      if (event.error && text) throw brokeOff();
      onEvent?.(event);
      if (event.error) throw new AiError("other", `The AI stopped early. It said: ${(event.error.message ?? "").slice(0, 200)}`);
      const choice = event.choices?.[0];
      if (choice?.finish_reason === "length") cut = true;
      if (choice?.delta?.content) onText((text += choice.delta.content));
    }
    if (done) return cut ? cutShort(text) : text;
  }
}

export interface ChatOptions {
  maxTokens: number;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
  /** The model that answered. OpenRouter may switch to a backup by itself. */
  onModel?: (model: string) => void;
}

/** Keep the thinking short. It comes out of the answer's room, and you'd be
 *  looking at nothing while it runs. */
function thinkLess({ provider, model, effort }: Connection): Record<string, unknown> {
  if (provider === "openrouter") return effort?.[model] ? { reasoning: { effort: effort[model] } } : {};
  if (provider === "groq") return /gpt-oss/.test(model) ? { reasoning_effort: "low" } : /qwen/.test(model) ? { reasoning_effort: "none" } : {};
  if (provider === "gemini") return /^gemini/.test(model) ? { reasoning_effort: "low" } : {};
  if (provider === "deepseek") return { thinking: { type: "disabled" } };
  return {};
}

/** One request to one model. OpenRouter also takes a list of backups and tries
 *  them within the same request, which counts once. `ask.ts` handles the rest. */
export async function chat(conn: Connection, messages: ChatMessage[], { maxTokens, signal, onText, onModel }: ChatOptions, backups: string[] = []): Promise<string> {
  const provider = providerById(conn.provider);
  // Hang up on a model that goes silent. A long PDF takes longer to read.
  const stop = new AbortController();
  const patience = conn.provider === "ollama" ? Infinity : (provider.freeModels ? 20_000 : 60_000) + messages.reduce((n, m) => n + m.content.length, 0) / 12;
  let silent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    if (patience < Infinity) timer = setTimeout(() => ((silent = true), stop.abort()), patience);
  };
  const leave = () => stop.abort();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", leave, { once: true });

  let text = "";
  try {
    heard();
    const res = await fetch(`${provider.base}/chat/completions`, {
      method: "POST",
      headers: { ...headersFor(conn.key), ...credit(conn.provider) },
      signal: stop.signal,
      body: JSON.stringify({
        model: conn.model,
        ...(backups.length ? { models: [conn.model, ...backups] } : {}),
        messages,
        stream: true,
        [provider.maxTokensField]: maxTokens,
        // Low, because the job is copying exact words. OpenAI and xAI refuse
        // the setting on some models, so they keep their own default.
        ...(conn.provider === "openai" || conn.provider === "xai" ? {} : { temperature: 0.2 }),
        ...thinkLess(conn),
      }),
    });
    if (!res.ok) throw await refusal(res, provider);
    let told = false;
    const answer = await readStream(
      res,
      (soFar) => onText?.((text = soFar)),
      (event) => {
        heard();
        if (event.error) throw explain(provider, Number(event.error.code) || 502, JSON.stringify({ error: event.error }));
        if (!told) onModel?.(event.model && conn.provider === "openrouter" ? event.model : conn.model);
        told = true;
      },
    );
    if (!answer.trim()) throw new AiError("other", "The AI sent back an empty answer. Try again, or pick another model.");
    return answer;
  } catch (err) {
    if (silent) throw text ? new AiError("network", "The answer broke off halfway. Try again.") : full(provider);
    if (err instanceof AiError || (err as Error).name === "AbortError") throw err;
    throw new AiError("network", `Couldn’t reach ${provider.name}. Check your connection and try again.`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", leave);
  }
}
