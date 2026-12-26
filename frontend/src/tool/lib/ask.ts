// Ask on your own key, and carry on when something is full. Another free model
// steps in, or we wait a little, or you hear the real reason.

import type { ChatMessage } from "./prompt";
import { AiError, chat, type ChatOptions, type Connection } from "./providers";

/** The longest wait worth sitting through, in seconds. */
const PATIENCE = 75;

export interface Wait {
  /** When we ask again. */
  until: number;
  why: "limit" | "busy";
}

export interface AskOptions extends ChatOptions {
  /** Called when a wait starts, and with null when it's over. */
  onWait?: (wait: Wait | null) => void;
}

export function pause(seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Cancelled", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, seconds * 1000);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Models that said no, and when they're worth asking again. The next question
 *  skips them instead of running into the same wall. */
const resting = new Map<string, { until: number; error: AiError }>();

/** Who to ask, in order. OpenRouter takes up to three models in one request,
 *  as long as they want the same setting for thinking. */
export function groupsOf({ provider, model, backups = [], effort = {} }: Connection): string[][] {
  const groups: string[][] = [];
  for (const m of [model, ...backups]) {
    const last = groups.at(-1);
    if (provider === "openrouter" && last && last.length < 3 && effort[last[0]] === effort[m]) last.push(m);
    else groups.push([m]);
  }
  return groups;
}

export async function ask(conn: Connection, messages: ChatMessage[], { onWait, ...options }: AskOptions): Promise<string> {
  const groups = groupsOf(conn);
  const id = (group: string[]) => `${conn.key} ${group[0]}`;
  for (let waits = 0; ; waits++) {
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      if ((resting.get(id(group))?.until ?? 0) > Date.now()) continue;
      try {
        return await chat({ ...conn, model: group[0] }, messages, options, group.slice(1));
      } catch (err) {
        if (!(err instanceof AiError) || !["limit", "busy", "gone"].includes(err.kind)) throw err;
        if (err.kind === "gone" && group.length > 1) {
          // One missing model spoils the whole list, so ask them one by one.
          groups.splice(i--, 1, ...group.map((m) => [m]));
          continue;
        }
        const rest = err.retryAfter ?? (err.today || err.kind === "gone" ? 3600 : 15);
        for (const g of err.account ? groups : [group]) resting.set(id(g), { until: Date.now() + rest * 1000, error: err });
        if (err.account) break;
      }
    }
    // Everyone said no. Wait for whoever is back first, if that's soon.
    const next = groups.map((g) => resting.get(id(g))!).sort((a, b) => a.until - b.until)[0];
    const seconds = Math.max(0, (next.until - Date.now()) / 1000);
    const why = next.error.kind === "limit" ? "limit" : "busy";
    // A minute's limit passes. A full model may stay full, so give it one more go.
    if (next.error.kind === "gone" || seconds > PATIENCE || waits >= (why === "limit" ? 4 : 1)) throw next.error;
    onWait?.({ until: next.until, why });
    try {
      await pause(seconds + 0.3, options.signal);
    } finally {
      onWait?.(null);
    }
  }
}

/** "google/gemma-4-31b-it:free" as people say it. */
export const shortName = (model: string) => model.split("/").pop()!.replace(/:free$/, "");

/** Did another model than yours answer? Some companies add a date to the name. */
export const steppedIn = (conn: Connection, answered: string) => !answered.startsWith(conn.model.replace(/:free$/, ""));
