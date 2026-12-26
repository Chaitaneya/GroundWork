// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstToAnswer, Refusal, type Model } from "./answer";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const says = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const thinks = (reasoning: string) => `data: ${JSON.stringify({ choices: [{ delta: { reasoning, reasoning_content: reasoning } }] })}\n\n`;
const DONE = "data: [DONE]\n\n";

/** A reply that arrives piece by piece. A number is a pause in milliseconds. */
function reply(...pieces: (string | number)[]) {
  const cancelled = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      for (const p of pieces) {
        if (typeof p === "number") await wait(p);
        else if (cancelled.mock.calls.length) return;
        else c.enqueue(new TextEncoder().encode(p));
      }
      if (!cancelled.mock.calls.length) c.close();
    },
    cancel: cancelled,
  });
  return { stream, cancelled };
}
const model = (name: string, stream: () => ReadableStream<Uint8Array> | Promise<ReadableStream<Uint8Array>>, patience = 1000) => {
  return { name, patience, ask: vi.fn<Model["ask"]>(async () => stream()) };
};
const refuses = (name: string, error: Error) => model(name, () => Promise.reject(error));
const nobodyLeft = new AbortController().signal;

/** Everything the visitor would receive, passed on the way the Worker does it. */
async function heard(answer: Awaited<ReturnType<typeof firstToAnswer>>) {
  if (typeof answer === "string") return answer;
  const got = [...answer.seen];
  await answer.rest.pipeTo(new WritableStream({ write: (chunk) => void got.push(chunk) }));
  return { from: answer.model, text: Buffer.concat(got).toString("utf8") };
}

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("firstToAnswer", () => {
  it("passes on the first model's reply without losing a byte", async () => {
    const whole = [says(""), says("यीस्ट"), says(" 60"), DONE];
    const backup = model("backup", () => reply(says("no")).stream);
    const answer = await firstToAnswer([model("first", () => reply(...whole).stream), backup], nobodyLeft);
    expect(await heard(answer)).toEqual({ from: "first", text: whole.join("") });
    expect(backup.ask).not.toHaveBeenCalled();
  });

  it("copes with a line cut in half, even inside a letter", async () => {
    const bytes = new TextEncoder().encode(says("है") + DONE);
    const stream = () => new ReadableStream<Uint8Array>({ start(c) { bytes.forEach((b) => c.enqueue(Uint8Array.of(b))); c.close(); } });
    expect(await heard(await firstToAnswer([model("first", stream)], nobodyLeft))).toEqual({ from: "first", text: says("है") + DONE });
  });

  it("asks the next model when one is slow to start, and hangs up on the slow one", async () => {
    const slow = reply(300, says("late"));
    const first = model("slow", () => slow.stream, 20);
    const answer = await firstToAnswer([first, model("backup", () => reply(says("here")).stream)], nobodyLeft);
    expect(await heard(answer)).toMatchObject({ from: "backup" });
    expect(first.ask.mock.calls[0][0].aborted).toBe(true);
    expect(slow.cancelled).toHaveBeenCalled();
  });

  it("asks the next model when one never picks up", async () => {
    const silent = model("silent", () => new Promise(() => {}), 20);
    expect(await heard(await firstToAnswer([silent, model("backup", () => reply(says("here")).stream)], nobodyLeft))).toMatchObject({ from: "backup" });
  });

  it("doesn't cut off a slow answer that has started", async () => {
    const first = model("first", () => reply(says("One"), 60, says(" two"), DONE).stream, 20);
    expect(await heard(await firstToAnswer([first], nobodyLeft))).toEqual({ from: "first", text: says("One") + says(" two") + DONE });
    expect(first.ask.mock.calls[0][0].aborted).toBe(false);
  });

  it.each([
    ["only thinks", [thinks("The user wants"), thinks(" facts"), DONE]],
    ["writes a lone dash", [thinks("Hmm"), says("- "), says("\n"), DONE]],
    ["sends an error instead", ['data: {"error":{"message":"overloaded"}}\n\n']],
    ["sends nothing", []],
  ])("asks the next model when one %s", async (_, pieces) => {
    const answer = await firstToAnswer([model("blank", () => reply(...pieces).stream), model("backup", () => reply(says("here")).stream)], nobodyLeft);
    expect(await heard(answer)).toMatchObject({ from: "backup" });
  });

  it("tells used up for today from busy", async () => {
    const spent = () => refuses("spent", new Refusal("daily", true));
    expect(await firstToAnswer([spent(), refuses("spent too", new Refusal("daily", true))], nobodyLeft)).toBe("used_up");
    expect(await firstToAnswer([spent(), refuses("busy", new Refusal("status 429"))], nobodyLeft)).toBe("busy");
    expect(await firstToAnswer([spent(), refuses("down", new TypeError("fetch failed"))], nobodyLeft)).toBe("busy");
    expect(await firstToAnswer([], nobodyLeft)).toBe("busy");
  });

  it("gives a stuck model a second try, but not one that's used up", async () => {
    const replies = [new Promise<never>(() => {}), Promise.resolve(reply(says("second")).stream)];
    const stuck = model("stuck", () => replies.shift()!, 20);
    const busy = refuses("busy", new Refusal("status 429"));
    expect(await heard(await firstToAnswer([stuck, busy, { ...stuck }], nobodyLeft))).toEqual({ from: "stuck", text: says("second") });
    const spent = refuses("spent", new Refusal("daily", true));
    expect(await firstToAnswer([spent, { ...spent }], nobodyLeft)).toBe("used_up");
    expect(spent.ask).toHaveBeenCalledTimes(1);
  });

  it("stops asking when the visitor leaves", async () => {
    const visitor = new AbortController();
    const first = model("first", () => reply(200, says("late")).stream);
    const backup = model("backup", () => reply(says("here")).stream);
    setTimeout(() => visitor.abort(), 20);
    expect(await firstToAnswer([first, backup], visitor.signal)).toBe("gone");
    expect(first.ask.mock.calls[0][0].aborted).toBe(true);
    expect(backup.ask).not.toHaveBeenCalled();
  });

  it("ends an answer that has started when the visitor leaves", async () => {
    const visitor = new AbortController();
    const first = model("first", () => reply(says("One"), 50, says("two")).stream);
    expect(typeof (await firstToAnswer([first], visitor.signal))).toBe("object");
    visitor.abort();
    expect(first.ask.mock.calls[0][0].aborted).toBe(true);
  });
});
