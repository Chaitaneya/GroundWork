import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "groundwork_token";
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
/** A fresh copy of the module, as after a page load. */
const load = () => {
  vi.resetModules();
  return import("./api");
};
const sentTokens = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map(([, init]) => (init.headers as Headers).get("Authorization"));

describe("a token the server turns down", () => {
  beforeEach(() => {
    localStorage.setItem(KEY, "old");
    history.replaceState(null, "", "/reset-password"); // a page that must not get redirected
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("is dropped", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(401, { detail: "Invalid or expired token" })));
    const api = await load();
    await expect(api.fetchMe()).rejects.toMatchObject({ status: 401 });
    expect(api.hasToken()).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("is swapped for the one another tab saved", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(401)).mockResolvedValueOnce(reply(200, { id: 1 }));
    vi.stubGlobal("fetch", fetch);
    const api = await load();
    localStorage.setItem(KEY, "new"); // the password was changed in another tab
    await expect(api.fetchMe()).resolves.toEqual({ id: 1 });
    expect(sentTokens(fetch)).toEqual(["Bearer old", "Bearer new"]);
    expect(localStorage.getItem(KEY)).toBe("new");
  });

  it("doesn't go round in circles when both are dead", async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(reply(401)));
    vi.stubGlobal("fetch", fetch);
    const api = await load();
    localStorage.setItem(KEY, "new");
    await expect(api.fetchMe()).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

it("changing the password keeps this device signed in", async () => {
  localStorage.setItem(KEY, "old");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, { access_token: "fresh" })));
  const api = await load();
  await api.changePassword("a", "b");
  expect(localStorage.getItem(KEY)).toBe("fresh");
  vi.unstubAllGlobals();
  localStorage.clear();
});
