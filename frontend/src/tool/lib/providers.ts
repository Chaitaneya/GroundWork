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
  /** Model names to pick first, best first. */
  prefer: RegExp[];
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
    prefer: [/gpt-oss-120b/, /gpt-oss-20b/, /qwen/],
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
    prefer: [/z-ai\/glm.*:free/, /nemotron.*(ultra|super).*:free/, /gemma.*31b.*:free/, /:free$/],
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
}

export class AiError extends Error {
  /** Seconds to wait before trying again, when the company said so. */
  retryAfter?: number;
  kind: "key" | "limit" | "credit" | "size" | "network" | "other";
  constructor(kind: AiError["kind"], message: string, retryAfter?: number) {
    super(message);
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

function headersFor(key: string): HeadersInit {
  return key ? { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
}

async function toError(res: Response, name: string): Promise<AiError> {
  let detail = "";
  try {
    const raw: unknown = await res.json();
    const body = (Array.isArray(raw) ? raw[0] : raw) as { error?: { message?: string } | string };
    detail = typeof body.error === "string" ? body.error : (body.error?.message ?? "");
  } catch {
    // no JSON in the reply; the status code has to do
  }
  const wait = Number(res.headers.get("retry-after")) || Number(/try again in ([\d.]+)s/i.exec(detail)?.[1]) || undefined;
  if (res.status === 401 || res.status === 403 || /api key not valid|invalid api key/i.test(detail)) {
    return new AiError("key", `${name} didn’t accept this key. Check it or make a new one.`);
  }
  if (res.status === 402) return new AiError("credit", `This ${name} account is out of credit.`);
  if (res.status === 413 || /too large|context length|maximum context/i.test(detail)) {
    return new AiError("size", `That was too much text for this ${name} model in one go.`);
  }
  if (res.status === 429) {
    return new AiError("limit", `You’ve hit ${name}’s limit for now.${wait ? ` Try again in ${Math.ceil(wait)} seconds.` : ""}`, wait);
  }
  return new AiError("other", `${name} had a problem (${res.status}).${detail ? ` It said: ${detail.slice(0, 200)}` : ""}`);
}

interface ListedModel {
  id: string;
  context_length?: number;
  architecture?: { output_modalities?: string[] };
}

const NOT_CHAT = /embed|whisper|tts|audio|image|vision-preview|guard|moderation|realtime|transcribe|dall|imagen|veo|sora|orpheus|safeguard|rerank|codex|computer-use|live/i;
/** Models that open web pages on their own. A hostile PDF could tell one to
 *  visit an address made of your text, and our page can't stop their server. */
const BROWSES = /compound|sonar|search|research|:online|^openrouter\//i; // openrouter/auto may pick any of them

/** Ask the company which models this key can use. Doubles as the key check. */
export async function listModels(id: ProviderId, key: string): Promise<string[]> {
  const provider = providerById(id);
  try {
    if (id === "openrouter") {
      // OpenRouter's model list is public, so check the key separately.
      const check = await fetch(`${provider.base}/key`, { headers: headersFor(key) });
      if (!check.ok) throw await toError(check, provider.name);
    }
    const res = await fetch(`${provider.base}/models`, { headers: headersFor(key) });
    if (!res.ok) throw await toError(res, provider.name);
    const body = (await res.json()) as { data?: ListedModel[] };
    const usable = (body.data ?? [])
      .filter((m) => !m.architecture?.output_modalities || m.architecture.output_modalities.includes("text"))
      .filter((m) => !m.context_length || m.context_length >= 32_000)
      .map((m) => m.id.replace(/^models\//, ""))
      .filter((m) => !NOT_CHAT.test(m) && !BROWSES.test(m) && !m.startsWith("~"));
    return usable.sort((a, b) => rank(provider, a) - rank(provider, b) || b.localeCompare(a, "en", { numeric: true }));
  } catch (err) {
    if (err instanceof AiError) throw err;
    throw new AiError("network", `Couldn’t reach ${provider.name}. Check your connection and try again.`);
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

/** Read a server-sent-events reply, handing over the full text so far. */
export async function readStream(res: Response, onText: (soFar: string) => void): Promise<string> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let text = "";
  let cut = false;
  for (;;) {
    const { done, value } = await reader.read().catch((err: Error) => {
      if (err.name === "AbortError") throw err; // you pressed Stop
      throw new AiError("network", "The answer broke off halfway. Try again.");
    });
    if (value) buffer += value;
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data || data === "[DONE]") continue;
      let event: { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; error?: { message?: string } };
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }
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
}

export async function chat(conn: Connection, messages: ChatMessage[], { maxTokens, signal, onText }: ChatOptions): Promise<string> {
  const provider = providerById(conn.provider);
  let res: Response;
  try {
    res = await fetch(`${provider.base}/chat/completions`, {
      method: "POST",
      headers: headersFor(conn.key),
      signal,
      body: JSON.stringify({
        model: conn.model,
        messages,
        stream: true,
        [provider.maxTokensField]: maxTokens,
        // Low, because the job is copying exact words. OpenAI and xAI refuse
        // the setting on some models, so they keep their own default.
        ...(conn.provider === "openai" || conn.provider === "xai" ? {} : { temperature: 0.2 }),
        // Thinking eats into the answer's room, so keep it short where we can.
        ...(conn.provider !== "groq" ? {} : conn.model.includes("gpt-oss") ? { reasoning_effort: "low" } : conn.model.includes("qwen") ? { reasoning_effort: "none" } : {}),
      }),
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new AiError("network", `Couldn’t reach ${provider.name}. Check your connection and try again.`);
  }
  if (!res.ok) throw await toError(res, provider.name);
  const text = await readStream(res, onText ?? (() => {}));
  if (!text.trim()) throw new AiError("other", "The AI sent back an empty answer. Try again, or pick another model.");
  return text;
}
