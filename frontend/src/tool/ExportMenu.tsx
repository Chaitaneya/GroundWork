import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "../components/icons";
import { count } from "./lib/count";
import { cardsAsText, type Card } from "./lib/study";

/** Take the cards along, to Anki or to Quizlet. */
export default function ExportMenu({ cards, pdfName }: { cards: Card[]; pdfName: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 2400);
    return () => clearTimeout(timer);
  }, [note]);

  async function run(job: () => Promise<string>) {
    setOpen(false);
    button.current?.focus();
    try {
      setNote(await job());
    } catch {
      setNote("Didn’t work");
    }
  }

  async function anki() {
    const { ankiDeck } = await import("./lib/anki");
    const url = URL.createObjectURL(await ankiDeck(cards, pdfName));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pdfName.replace(/\.pdf$/i, "")}.apkg`;
    a.click();
    count("anki");
    setTimeout(() => URL.revokeObjectURL(url), 60_000); // an iPhone asks first, and you may take a while
    return "Saved";
  }
  async function quizlet() {
    await navigator.clipboard.writeText(cardsAsText(cards));
    count("quizlet");
    return "Copied";
  }

  const row = (title: string, help: string, job: () => Promise<string>) => (
    <button type="button" onClick={() => void run(job)} className="block w-full rounded-lg px-3 py-2.5 text-left hover:bg-well">
      <span className="block text-ui font-semibold text-ink">{title}</span>
      <span className="block text-note text-quiet">{help}</span>
    </button>
  );

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn btn-sm btn-quiet">
        {note && note !== "Didn’t work" && <CheckIcon className="-ml-0.5 h-4 w-4" />}
        <span aria-live="polite">{note || "Export"}</span>
      </button>
      {open && (
        <div className="material rise absolute top-[calc(100%+0.375rem)] right-0 z-20 w-[16.5rem] rounded-box p-1.5">
          {row("Anki deck", "Open it and Anki adds the cards.", anki)}
          {row("Copy for Quizlet", "Paste it into its import box.", quizlet)}
        </div>
      )}
    </div>
  );
}
