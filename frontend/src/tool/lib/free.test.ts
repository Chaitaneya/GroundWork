import { afterEach, describe, expect, it, vi } from "vitest";
import { askFree, freeLeft, FreeUnavailable } from "./free";
import type { FreeRequest } from "./prompt";

const question = { kind: "ask", question: "Why does bread rise?", passages: [], whole: true, pageCount: 3 } as unknown as FreeRequest;

/** What askFree throws when the server gives this answer. */
async function refusal(answer: Response): Promise<Error> {
  vi.stubGlobal("fetch", vi.fn(async () => answer));
  return askFree(question, () => {}).then(
    () => expect.fail("it should have been refused"),
    (err: Error) => err,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("a refused free question", () => {
  it("asks you to wait when Cloudflare stops a flood from your network", async () => {
    const before = freeLeft();
    const err = await refusal(new Response("error code: 1015", { status: 429, headers: { "Content-Type": "text/plain; charset=UTF-8" } }));
    expect(err.message).toBe("Too many requests from your network at once. Wait ten seconds and try again.");
    expect(err).not.toBeInstanceOf(FreeUnavailable); // that would open the sign-in box
    expect(freeLeft()).toBe(before);
  });

  it("offers to sign in when the free questions are gone for today", async () => {
    const err = await refusal(Response.json({ code: "day_limit" }, { status: 429 }));
    expect(err).toBeInstanceOf(FreeUnavailable);
    expect(err.message).toMatch(/^Today’s free questions have run out/);
  });

  it("says so on a copy of the site without free questions", async () => {
    const err = await refusal(new Response("<h1>Not found</h1>", { status: 404, headers: { "Content-Type": "text/html" } }));
    expect(err).toBeInstanceOf(FreeUnavailable);
    expect(err.message).toBe("Free questions aren’t switched on here.");
  });
});
