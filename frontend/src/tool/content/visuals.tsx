// Pictures made of the same pieces as the icon: pills for text, a chisel
// stroke for the line that matters.

import type { CSSProperties, ReactNode } from "react";

/** A small page of text lines, one of them marked. */
export function MiniPage({ lines, hit, className = "" }: { lines: number[]; hit?: number; className?: string }) {
  return (
    <div className={`page grid content-start gap-[7px] p-4 ${className}`} aria-hidden="true">
      {lines.map((width, i) =>
        i === hit ? (
          <span key={i} className="stroke -mx-1 -my-0.5 h-3 text-[12px]" style={{ width: `calc(${width}% + 0.5rem)` }} />
        ) : (
          <span key={i} className="h-[5px] rounded-full bg-[#d4d8de]" style={{ width: `${width}%` }} />
        ),
      )}
    </div>
  );
}

const COLS = 25;
const ROWS = 20;
const PAGE = 377;

/** Five hundred pages, drawn one by one. The yellow one is page 377. */
export function FiveHundredPages() {
  const col = (PAGE - 1) % COLS;
  const row = Math.floor((PAGE - 1) / COLS);
  return (
    <figure data-reveal className="needle relative">
      <svg viewBox={`0 0 ${COLS * 10} ${ROWS * 13}`} className="block w-full text-ink" role="img" aria-label="A grid of 500 small pages. Page 377 is marked.">
        <defs>
          <pattern id="pages" width="10" height="13" patternUnits="userSpaceOnUse">
            <rect x="1" y="1" width="8" height="11" rx="1.2" fill="currentColor" opacity="0.13" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#pages)" />
        <rect className="needle-hit" x={col * 10 + 1} y={row * 13 + 1} width="8" height="11" rx="1.2" fill="#ffe14d" stroke="#0e1116" strokeWidth="0.9" />
      </svg>
      <span
        className="needle-tag chip !absolute text-ui -translate-y-1/2"
        style={{ left: `${((col + 1.15) / COLS) * 100}%`, top: `${((row + 0.5) / ROWS) * 100}%` }}
      >
        p. 377
      </span>
    </figure>
  );
}

function Pills({ count, open }: { count: number; open?: boolean }) {
  return (
    <span className={`flex flex-wrap gap-1 ${open ? "[mask-image:linear-gradient(90deg,#000_35%,transparent)]" : ""}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className="h-[7px] w-[13px] rounded-full bg-ink" />
      ))}
    </span>
  );
}

/** Questions a day, drawn to count. */
export function Allowance({ rows }: { rows: { name: string; count: number; open?: boolean; text: ReactNode }[] }) {
  return (
    <div className="border-t border-line">
      {rows.map((r) => (
        <div key={r.name} className="grid gap-x-8 gap-y-3 border-b border-line py-6 @xl:grid-cols-[9.5rem_1fr]">
          <p className="font-semibold text-ink">{r.name}</p>
          <div>
            <Pills count={r.count} open={r.open} />
            <p className="mt-3 max-w-[56ch] text-body">{r.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** What stays and what leaves. */
export function Crossing() {
  return (
    <div data-reveal className="crossing grid gap-3 @2xl:grid-cols-[1.1fr_1fr]">
      <figure className="flex flex-col rounded-box bg-well p-5">
        <figcaption>
          <strong className="block font-semibold text-ink">On your device</strong>
          <span className="text-note text-quiet">The whole file, and the search.</span>
        </figcaption>
        <div className="relative mt-6 flex h-40 items-end pl-6" aria-hidden="true">
          <MiniPage lines={[70, 100, 94, 98, 61, 100, 92, 97, 88, 40]} className="absolute bottom-3 left-[7.25rem] w-32 opacity-70" />
          <MiniPage lines={[86, 100, 91, 96, 100, 55, 0, 100, 93, 72]} className="absolute bottom-1.5 left-[3.75rem] w-32 opacity-85" />
          <MiniPage lines={[52, 0, 100, 95, 98, 90, 97, 62, 100, 44]} hit={5} className="relative w-32" />
        </div>
      </figure>
      <figure className="flex flex-col overflow-hidden rounded-box p-5 shadow-[inset_0_0_0_1px_var(--color-line)]">
        <figcaption>
          <strong className="block font-semibold text-ink">Sent to the AI</strong>
          <span className="text-note text-quiet">Your question, and the text that matches it.</span>
        </figcaption>
        <div className="travels mt-6">
          <p className="w-fit rounded-full bg-ink px-3.5 py-1.5 text-note font-medium text-desk">How long does dough take in the fridge?</p>
          <p className="mt-3.5 font-doc text-[0.9375rem] leading-[1.65] text-ink">
            <span className="mark">In a fridge at 4 degrees the same dough takes 12 to 18 hours,</span> and the slow rise builds more flavour.
          </p>
        </div>
      </figure>
    </div>
  );
}

/** What the page tag says, case by case. These three come from our tests. */
export function Checks({ rows }: { rows: { quoted: string; page: ReactNode; result: ReactNode; meaning: string }[] }) {
  return (
    <div className="border-t border-line">
      {rows.map((r) => (
        <div key={r.meaning} className="grid gap-x-8 gap-y-3 border-b border-line py-6 @2xl:grid-cols-[1fr_1fr_11rem]">
          <div>
            <p className="text-note text-quiet">The AI quoted</p>
            <p className="mt-1 text-body text-ink">“{r.quoted}”</p>
          </div>
          <div>
            <p className="text-note text-quiet">Your PDF says</p>
            <p className="mt-1 font-doc text-[1rem] leading-relaxed text-ink">{r.page}</p>
          </div>
          <div>
            <p className="text-note text-quiet">You see</p>
            <p className="mt-1">{r.result}</p>
            <p className="mt-1.5 text-note">{r.meaning}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const TOOL_ART: Record<string, ReactNode> = {
  summary: (
    <div className="grid w-32 gap-2.5">
      {[88, 100, 72].map((w) => (
        <span key={w} className="flex items-center gap-2">
          <i className="h-[5px] rounded-full bg-quiet/45" style={{ width: `${w * 0.7}%` }} />
          <i className="stroke h-2.5 w-4 text-[10px]" />
        </span>
      ))}
    </div>
  ),
  cards: (
    <div className="relative h-20 w-32">
      <i className="absolute inset-0 rounded-[10px] bg-sheet shadow-[var(--shadow-page)] transition-transform duration-500 ease-spring [transform:rotate(-7deg)] group-hover:[transform:rotate(-13deg)_translateX(-6px)]" />
      <i className="absolute inset-0 rounded-[10px] bg-sheet shadow-[var(--shadow-page)] transition-transform duration-500 ease-spring [transform:rotate(3deg)] group-hover:[transform:rotate(8deg)_translateX(6px)]" />
      <span className="absolute inset-0 grid content-center gap-2 rounded-[10px] bg-sheet px-4 shadow-[var(--shadow-page)]">
        <i className="h-[5px] w-4/5 rounded-full bg-quiet/45" />
        <i className="h-[5px] w-1/2 rounded-full bg-quiet/45" />
      </span>
    </div>
  ),
  quiz: (
    <div className="grid w-32 gap-2">
      {[62, 84, 48].map((w, i) => (
        <span key={w} className={`flex h-5 items-center rounded-full px-2.5 ${i === 1 ? "bg-ink" : "bg-sheet shadow-[inset_0_0_0_1px_var(--color-line)]"}`}>
          <i className={`h-[4px] rounded-full ${i === 1 ? "bg-desk/80" : "bg-quiet/45"}`} style={{ width: `${w}%` }} />
        </span>
      ))}
    </div>
  ),
};

export function ToolLinks({ items }: { items: { href: string; art: string; name: string; text: string }[] }) {
  return (
    <div className="grid gap-3 @2xl:grid-cols-3">
      {items.map((t) => (
        <a key={t.href} href={t.href} className="group flex flex-col rounded-box bg-well p-5 transition-transform duration-300 ease-quick active:scale-[0.98]">
          <span aria-hidden="true" className="flex h-32 items-center justify-center">
            {TOOL_ART[t.art]}
          </span>
          <span className="mt-4 text-heading font-semibold text-ink">{t.name}</span>
          <span className="mt-1 text-ui">{t.text}</span>
        </a>
      ))}
    </div>
  );
}

/** Days until a card comes back, drawn to scale. */
export function Intervals({ days }: { days: number[] }) {
  const longest = Math.max(...days);
  return (
    <ol className="grid gap-3">
      {days.map((d, i) => (
        <li key={d} className="grid grid-cols-[4.5rem_1fr] items-center gap-4 text-ui">
          <span className="font-semibold text-ink tabular-nums">
            {d} {d === 1 ? "day" : "days"}
          </span>
          <i className="grow h-3 rounded-full bg-ink" data-reveal style={{ width: `${Math.max((d / longest) * 100, 3)}%`, "--delay": `${i * 90}ms` } as CSSProperties} />
        </li>
      ))}
    </ol>
  );
}
