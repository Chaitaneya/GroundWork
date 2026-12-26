// Where the visitor's key lives: in this browser, and nowhere else.
// By default it goes when the tab closes. "Remember" keeps it on the device.

import type { Connection } from "./providers";

const NAME = "groundwork_ai_key";

export function loadConnection(): Connection | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const saved = JSON.parse(store.getItem(NAME) ?? "null") as Connection | null;
      if (saved?.provider && saved.model) return saved;
    } catch {
      store.removeItem(NAME);
    }
  }
  return null;
}

export function isRemembered(): boolean {
  return localStorage.getItem(NAME) !== null;
}

export function saveConnection(conn: Connection, remember: boolean) {
  const value = JSON.stringify(conn);
  sessionStorage.setItem(NAME, value);
  if (remember) localStorage.setItem(NAME, value);
  else localStorage.removeItem(NAME);
}

export function forgetConnection() {
  sessionStorage.removeItem(NAME);
  localStorage.removeItem(NAME);
}
