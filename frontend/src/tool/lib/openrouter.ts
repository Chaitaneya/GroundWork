// "Continue with OpenRouter": the visitor signs in there, clicks approve, and a key
// comes back. No copying. This is OAuth with PKCE, which OpenRouter requires.
//
// It runs in a popup so the PDF stays open in the main tab. The popup hands
// the key over on a BroadcastChannel, which only pages on our own site can hear.

import { device } from "./store";

const PENDING = "groundwork_openrouter_pending";
const CHANNEL = "groundwork-openrouter";
export const CONNECT_PATH = "/connect";

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Must run inside a click, or the browser blocks the popup. */
export async function connectOpenRouter(signal: AbortSignal): Promise<string> {
  const popup = window.open("about:blank", "groundwork-openrouter", "width=520,height=720");
  if (!popup) throw new Error("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  device.setItem(PENDING, JSON.stringify({ verifier, state }));

  const url = new URL("https://openrouter.ai/auth");
  url.search = new URLSearchParams({
    callback_url: `${location.origin}${CONNECT_PATH}`,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: "S256",
    state,
    key_label: "GroundWork",
    expiration: "30-days",
  }).toString();
  popup.location.href = url.toString();

  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel(CHANNEL);
    const finish = () => {
      channel.close();
      device.removeItem(PENDING);
    };
    channel.onmessage = (e: MessageEvent<{ key?: string; error?: string }>) => {
      finish();
      if (e.data.key) resolve(e.data.key);
      else reject(new Error(e.data.error ?? "OpenRouter didn’t connect. Try again."));
    };
    signal.addEventListener("abort", () => {
      finish();
      reject(new DOMException("Cancelled", "AbortError"));
    });
  });
}

/** Runs in the popup after OpenRouter sends the visitor back. */
export async function finishConnect(search: string): Promise<void> {
  const channel = new BroadcastChannel(CHANNEL);
  try {
    const params = new URLSearchParams(search);
    const code = params.get("code");
    const pending = JSON.parse(device.getItem(PENDING) ?? "null") as { verifier: string; state: string } | null;
    if (!code) throw new Error("The sign-in didn’t finish. Try again when you’re ready.");
    if (!pending || params.get("state") !== pending.state) {
      throw new Error("This sign-in link is old or came from another tab. Start again from GroundWork.");
    }
    const res = await fetch("https://openrouter.ai/api/v1/auth/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, code_verifier: pending.verifier, code_challenge_method: "S256" }),
    });
    const body = (await res.json().catch(() => ({}))) as { key?: string };
    if (!res.ok || !body.key) throw new Error("OpenRouter didn’t hand over a key. Try again.");
    channel.postMessage({ key: body.key });
  } catch (err) {
    channel.postMessage({ error: (err as Error).message });
    throw err;
  } finally {
    channel.close();
  }
}
