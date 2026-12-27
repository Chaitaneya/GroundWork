import type { CSSProperties, MouseEvent } from "react";
import { TOOLS, type Mode, type PageInfo } from "./pages";

export const MODES = TOOLS.map((t) => t.mode);
const at = (mode: Mode) => MODES.indexOf(mode);
/** Where four words don't fit next to each other. See .segment in index.css. */
const SHORT: Partial<Record<Mode, string>> = { cards: "Cards" };

/** Before a PDF is open. Each tab has its own address, and switches in place. */
export function PageTabs({ mode, onPick }: { mode: Mode; onPick: (page: PageInfo, e: MouseEvent) => void }) {
  return (
    <nav aria-label="Tools" className="segments" style={{ "--n": TOOLS.length, "--i": at(mode) } as CSSProperties}>
      {TOOLS.map((t) => (
        <a key={t.mode} href={t.path} onClick={(e) => onPick(t, e)} aria-current={t.mode === mode ? "page" : undefined} data-short={SHORT[t.mode]} className="segment">
          {t.tab}
        </a>
      ))}
    </nav>
  );
}

/** With a PDF open. */
export function ToolTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const step = (by: number) => {
    const next = MODES[(at(mode) + by + MODES.length) % MODES.length];
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="Tools"
      className="segments"
      style={{ "--n": TOOLS.length, "--i": at(mode) } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
    >
      {TOOLS.map((t) => (
        <button
          key={t.mode}
          type="button"
          role="tab"
          id={`tab-${t.mode}`}
          aria-selected={mode === t.mode}
          aria-controls={`panel-${t.mode}`}
          tabIndex={mode === t.mode ? 0 : -1}
          onClick={() => onChange(t.mode)}
          data-short={SHORT[t.mode]}
          className="segment"
        >
          {t.tab}
        </button>
      ))}
    </div>
  );
}
