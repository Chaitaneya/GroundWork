import type { CSSProperties } from "react";
import type { Mode } from "./content/types";

export const TABS: { id: Mode; label: string; path: string }[] = [
  { id: "ask", label: "Ask", path: "/" },
  { id: "summary", label: "Summary", path: "/pdf-summarizer" },
  { id: "cards", label: "Flashcards", path: "/pdf-to-flashcards" },
  { id: "quiz", label: "Quiz", path: "/pdf-to-quiz" },
];

const at = (mode?: Mode) => TABS.findIndex((t) => t.id === mode);

/** On the public pages each tab is a page of its own, so these are links. */
export function PageTabs({ mode }: { mode?: Mode }) {
  return (
    <nav aria-label="Tools" className="segments" data-none={mode ? undefined : ""} style={{ "--n": TABS.length, "--i": Math.max(0, at(mode)) } as CSSProperties}>
      {TABS.map((t) => (
        <a key={t.id} href={t.path} aria-current={t.id === mode ? "page" : undefined} className="segment">
          {t.label}
        </a>
      ))}
    </nav>
  );
}

/** With a PDF open they switch in place. */
export function ToolTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const step = (by: number) => {
    const next = TABS[(at(mode) + by + TABS.length) % TABS.length];
    onChange(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="Tools"
      className="segments"
      style={{ "--n": TABS.length, "--i": at(mode) } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
    >
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={mode === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={mode === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className="segment"
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
