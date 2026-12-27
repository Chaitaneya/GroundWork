import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const KEY = "groundwork_token";
const people: Record<string, { id: number; display_name: string }> = {
  "Bearer ana": { id: 1, display_name: "Ana" },
  "Bearer ana, new password": { id: 1, display_name: "Ana" },
  "Bearer ben": { id: 2, display_name: "Ben" },
};

/** One tab of the library, as after a page load. It shows who is signed in. */
async function open() {
  vi.resetModules();
  const { AuthProvider, useAuth } = await import("./auth");
  function Who() {
    const { user, initializing } = useAuth();
    return <p>{initializing ? "Waiting" : (user?.display_name ?? "Nobody")}</p>;
  }
  render(
    <AuthProvider>
      <Who />
    </AuthProvider>,
  );
}
/** What this tab hears when another one changes the login. */
const elsewhere = (token: string | null, event = "storage") =>
  act(async () => {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(event));
  });

beforeEach(() => {
  localStorage.setItem(KEY, "ana");
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => new Response(JSON.stringify(people[(init.headers as Headers).get("Authorization")!]))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("signs out when another tab does", async () => {
  await open();
  await screen.findByText("Ana");
  await elsewhere(null);
  expect(screen.getByText("Nobody")).toBeTruthy();
});

it("notices it when it wakes up, and lets the next person in", async () => {
  await open();
  await screen.findByText("Ana");
  await elsewhere(null, "pageshow");
  expect(screen.getByText("Nobody")).toBeTruthy();
  await elsewhere("ben");
  expect(await screen.findByText("Ben")).toBeTruthy();
});

it("stays when the password changed in another tab", async () => {
  await open();
  await screen.findByText("Ana");
  await elsewhere("ana, new password");
  expect(screen.getByText("Ana")).toBeTruthy();
});
