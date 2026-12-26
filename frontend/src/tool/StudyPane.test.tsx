import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteChecker } from "./lib/citations";
import { freeLeft, USED_UP } from "./lib/free";
import type { StudyKind } from "./lib/prompt";
import { PdfIndex } from "./lib/search";
import StudyPane from "./StudyPane";

const pages = Array.from({ length: 60 }, (_, i) => ({
  page: i + 1,
  text: `Fact number ${i + 1} says the bridge span is ${i + 1}00 metres long. ` + "Plain filler words follow here. ".repeat(30),
}));
const card = (n: number) => JSON.stringify({ question: `How long is span ${n}?`, answer: `${n}00 metres`, page: n, quote: `the bridge span is ${n}00 metres` });
const question = (n: number) => JSON.stringify({ question: `How long is span ${n}?`, answer: `${n}00 metres`, wrong: ["1 metre", "2 metres", "3 metres"], page: n, quote: `the bridge span is ${n}00 metres` });
const reply = (text: string) =>
  new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });

const fetchMock = vi.fn<typeof fetch>();
const onNeedKey = vi.fn();
const onFreeUsed = vi.fn();
const nothing = () => {};

function show(kind: StudyKind, left = 2, of = pages) {
  render(
    <StudyPane kind={kind} index={new PdfIndex(of)} silent={[]} checker={new QuoteChecker(of)} pdfName="Bridges.pdf" connection={null} freeLeft={left}
      current={null} onStart={nothing} onNext={nothing} onFreeUsed={onFreeUsed} onNeedKey={onNeedKey} onKeyEnded={nothing} onJump={nothing} onEvidence={nothing} />,
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const sent = () => JSON.parse(String(fetchMock.mock.calls[0][1]!.body)) as { kind: string; passages: { page: number; text: string }[] };

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", fetchMock.mockReset());
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }));
  onNeedKey.mockReset();
  onFreeUsed.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("without a sign-in", () => {
  it("makes a free deck from all over the PDF, in one request", async () => {
    fetchMock.mockResolvedValue(reply([card(1), card(30), card(60)].join("\n")));
    show("cards");
    expect(screen.getByText("Free without signing in. 2 left today.")).toBeTruthy();
    press("Make flashcards");
    expect(await screen.findByText("How long is span 1?")).toBeTruthy();
    await waitFor(() => expect(onFreeUsed).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { kind, passages } = sent();
    expect(kind).toBe("cards");
    expect(passages[0].page).toBeLessThan(13);
    expect(passages.at(-1)!.page).toBeGreaterThan(45);
    expect(passages.reduce((n, p) => n + p.text.length, 0)).toBeLessThan(14_000);
    expect(freeLeft()).toBe(1);
    expect(onNeedKey).not.toHaveBeenCalled();
  });

  it.each([
    ["cards", "Make flashcards", card(1), "0 of 10"],
    ["quiz", "Make a quiz", question(1), "1 of 10"],
  ] as const)("counts to the end from the start, while the AI still writes the %s", async (kind, make, first, counter) => {
    let write!: ReadableStreamDefaultController<Uint8Array>;
    const send = (text: string) => write.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (write = c) });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
    show(kind);
    press(make);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    send(first + "\n");
    expect(await screen.findByText(counter)).toBeTruthy();

    // Faster than the AI? Then you wait for the next one, and it isn't the end.
    if (kind === "cards") {
      press("Show the answer");
      press("Knew it");
    } else {
      press("100 metres");
      press("Next");
    }
    expect(await screen.findByText(/^You’re quicker than the AI/)).toBeTruthy();
    write.close();
    expect(await screen.findByText("1 of 1")).toBeTruthy();
  });

  it("asks for a sign-in once the free ones are gone, or for a bigger deck", () => {
    show("cards", 0);
    press("Make flashcards");
    expect(onNeedKey).toHaveBeenLastCalledWith(USED_UP);
    cleanup();
    show("cards");
    fireEvent.change(screen.getByLabelText("Cards"), { target: { value: "20" } });
    press("Make flashcards");
    expect(onNeedKey).toHaveBeenLastCalledWith(expect.stringContaining("More than 10"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("doesn’t blame you when others on your network used the free ones", async () => {
    fetchMock.mockResolvedValue(Response.json({ code: "visitor_limit" }, { status: 429 }));
    show("quiz");
    press("Make a quiz");
    await waitFor(() => expect(onNeedKey).toHaveBeenCalledWith(expect.stringContaining("for your network")));
    expect(freeLeft()).toBe(0);
  });

  it("offers a sign-in when the day is used up, and doesn’t count that", async () => {
    fetchMock.mockResolvedValue(Response.json({ code: "day_limit" }, { status: 429 }));
    show("quiz");
    press("Make a quiz");
    await waitFor(() => expect(onNeedKey).toHaveBeenCalledWith(expect.stringContaining("run out for all visitors")));
    expect(freeLeft()).toBe(2);
  });

  it("says where a free summary of a long PDF stops", async () => {
    fetchMock.mockResolvedValue(reply("It is about bridges [[p1|the bridge span is 100 metres]]."));
    show("summary");
    press("Summarize");
    const note = await screen.findByText(/^This covers the text up to page/);
    const last = sent().passages.at(-1)!.page;
    expect(last).toBeGreaterThan(10);
    expect(last).toBeLessThan(60);
    expect(note.textContent).toBe(`This covers the text up to page ${last}.`);
    expect(screen.getByText(new RegExp(`Free up to page ${last}`))).toBeTruthy();
  });

  it("covers a short PDF whole, and says nothing about it", async () => {
    show("summary", 1, pages.slice(0, 5));
    expect(screen.getByText("Free without signing in. 1 left today.")).toBeTruthy();
  });
});
