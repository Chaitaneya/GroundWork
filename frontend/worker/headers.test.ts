// @vitest-environment node
import { describe, expect, it } from "vitest";
import { APP_HEADERS, LIBRARY, TOOL_HEADERS } from "./headers";

// Vercel reads its headers from a plain JSON file, so they exist twice. This
// keeps the copy honest. After changing headers.ts, run: npm test -- -u
const list = (headers: Record<string, string>) => Object.entries(headers).map(([key, value]) => ({ key, value }));
const library = LIBRARY.join("|");
const wanted = {
  cleanUrls: true,
  headers: [
    { source: `/((?!(?:${library})(?:/|$)).*)`, headers: list(TOOL_HEADERS) },
    { source: `/(${library})`, headers: list(APP_HEADERS) },
    { source: `/(${library})/(.*)`, headers: list(APP_HEADERS) },
  ],
  rewrites: [{ source: "/((?!api/).*)", destination: "/app" }],
};

describe("headers", () => {
  it("are the same on Vercel as on Cloudflare", async () => {
    await expect(`${JSON.stringify(wanted, null, 2)}\n`).toMatchFileSnapshot("../vercel.json");
  });

  it("let a page with a key in it talk to the AI companies and nobody else", () => {
    const policy = TOOL_HEADERS["Content-Security-Policy"];
    const allowed = /connect-src ([^;]+)/.exec(policy)![1].split(" ");
    expect(allowed[0]).toBe("'self'");
    expect(allowed.slice(1).every((host) => /^https:\/\/[a-z.]+$/.test(host))).toBe(true);
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toMatch(/unsafe-eval'(?<!wasm-unsafe-eval')|\*/);
    expect(/script-src ([^;]+)/.exec(policy)![1]).not.toContain("unsafe-inline");
  });
});
