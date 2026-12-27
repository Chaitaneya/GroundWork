import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCached, invalidate } from "./cache";

// cache.ts's Map is a module singleton — clear it between tests via
// invalidate("") so tests don't leak state into each other.
beforeEach(() => {
  invalidate("");
});

describe("getCached", () => {
  it("returns a fresh hit without calling the fetcher again", async () => {
    const fetcher = vi.fn().mockResolvedValue("v1");
    await getCached("k", fetcher);
    const second = await getCached("k", fetcher);
    expect(second).toBe("v1");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refetches once the entry has expired", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2");
    await getCached("k", fetcher, 10);
    await new Promise((r) => setTimeout(r, 20));
    const second = await getCached("k", fetcher, 10);
    expect(second).toBe("v2");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("dedupes synchronous double-invoke (StrictMode pattern)", async () => {
    const fetcher = vi.fn().mockResolvedValue("v");
    const [a, b] = [getCached("k", fetcher), getCached("k", fetcher)]; // no await between
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toBe("v");
    expect(rb).toBe("v");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not cache a rejected fetch, and retries on the next call", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("v");
    await expect(getCached("k", fetcher)).rejects.toThrow("boom");
    const second = await getCached("k", fetcher);
    expect(second).toBe("v");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("invalidate", () => {
  it("clears an exact key", async () => {
    const fetcher = vi.fn().mockResolvedValue("v");
    await getCached("subjects", fetcher);
    invalidate("subjects");
    await getCached("subjects", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("clears every key sharing a prefix", async () => {
    const fetcher = vi.fn().mockResolvedValue("v");
    await getCached("topics:1", fetcher);
    await getCached("topics:2", fetcher);
    invalidate("topics:");
    await getCached("topics:1", fetcher);
    await getCached("topics:2", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("doesn't keep an answer that was on its way when you signed out", async () => {
    let arrive = (_: string) => {};
    const slow = getCached("dashboard", () => new Promise<string>((done) => (arrive = done)));
    invalidate("");
    const next = getCached("dashboard", () => Promise.resolve("Ben's cards"));
    arrive("Ana's cards");
    expect(await slow).toBe("Ana's cards");
    expect(await next).toBe("Ben's cards");
    expect(await getCached("dashboard", () => Promise.resolve("asked again"))).toBe("Ben's cards");
  });

  it("clears everything on an empty-string prefix (sign-out)", async () => {
    const fetcher = vi.fn().mockResolvedValue("v");
    await getCached("dashboard", fetcher);
    await getCached("subjects", fetcher);
    invalidate("");
    await getCached("dashboard", fetcher);
    await getCached("subjects", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
