// Asks the AI models in order and keeps the first one that starts to answer.
// Plain code with nothing from Cloudflare in it, so the tests can run it.

export interface Model {
  name: string;
  /** Milliseconds to wait for the first word before asking the next model. */
  patience: number;
  /** Sends the question. Resolves to the reply as server-sent events. */
  ask: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>;
}

/** A model that said no, or said nothing. */
export class Refusal extends Error {
  /** It won't answer again until tomorrow. */
  usedUp: boolean;
  constructor(message: string, usedUp = false) {
    super(message);
    this.usedUp = usedUp;
  }
}

export interface Started {
  model: string;
  /** What we read while waiting for the first word. Send this first. */
  seen: Uint8Array[];
  rest: ReadableStream<Uint8Array>;
}

/** Does this line of the reply hold a letter or a digit of the answer? */
function hasWord(line: string): boolean {
  // Private thinking comes in fields with other names. Skip it unparsed: some
  // models send thousands of those lines, and we get 10 ms of computing time.
  if (!/"content":\s*"(?!")/.test(line)) return false;
  try {
    const event = JSON.parse(line.slice(line.indexOf("{"))) as { choices?: { delta?: { content?: string } }[] };
    return /[\p{L}\p{N}]/u.test(event.choices?.[0]?.delta?.content ?? "");
  } catch {
    return false;
  }
}

/** Read up to the first word. Some replies never get there: they hold only
 *  thinking, a lone dash or an error message. */
async function untilFirstWord(stream: ReadableStream<Uint8Array>, stopped: Promise<never>): Promise<Uint8Array[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const seen: Uint8Array[] = [];
  let unfinished = "";
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), stopped]);
      if (value) seen.push(value);
      const lines = (unfinished + decoder.decode(value, { stream: !done })).split("\n");
      unfinished = done ? "" : lines.pop()!;
      if (lines.some(hasWord)) {
        reader.releaseLock();
        return seen;
      }
      if (done) throw new Refusal("blank answer");
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err;
  }
}

/** The first model that starts writing in time. Otherwise why there is none:
 *  all are used up for today, at least one is only busy, or the visitor left.
 *  A model can be on the list twice, for a second try. */
export async function firstToAnswer(models: Model[], visitor: AbortSignal): Promise<Started | "used_up" | "busy" | "gone"> {
  const usedUp = new Set<string>();
  let busy = models.length === 0;
  for (const model of models) {
    if (visitor.aborted) return "gone";
    if (usedUp.has(model.name)) continue;
    const stop = new AbortController();
    const slow = setTimeout(() => stop.abort(new Refusal("too slow")), model.patience);
    // Stays on after the first word, so a closed page also ends the answer.
    visitor.addEventListener("abort", () => stop.abort(visitor.reason), { once: true });
    const stopped = new Promise<never>((_, reject) => {
      stop.signal.addEventListener("abort", () => reject(stop.signal.reason as Error), { once: true });
    });
    stopped.catch(() => {}); // it can also fire once nobody is waiting for it
    try {
      const stream = await Promise.race([model.ask(stop.signal), stopped]);
      const seen = await untilFirstWord(stream, stopped);
      return { model: model.name, seen, rest: stream };
    } catch (err) {
      stop.abort(err);
      if (visitor.aborted) return "gone";
      if (err instanceof Refusal && err.usedUp) usedUp.add(model.name);
      else busy = true;
      console.warn(`no answer from ${model.name}:`, err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(slow);
    }
  }
  return busy ? "busy" : "used_up";
}
