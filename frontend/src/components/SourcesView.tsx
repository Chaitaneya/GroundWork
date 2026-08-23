import { useState } from "react";
import { Link } from "react-router-dom";
import type { Chunk } from "../api";
import { locatorLabel } from "../format";

/** Expandable "show sources" affordance for AI-generated items — renders the
 *  exact passages (page for files, timestamp for videos) the item came from. */
export default function SourcesView({ fetch }: { fetch: () => Promise<Chunk[]> }) {
  const [chunks, setChunks] = useState<Chunk[] | null>(null);
  const [open, setOpen] = useState(false);

  async function toggle() {
    if (!open && chunks === null) setChunks(await fetch());
    setOpen(!open);
  }

  return (
    <div>
      <button
        onClick={toggle}
        className="text-xs font-medium text-blue hover:underline"
      >
        {open ? "Hide sources" : "Show sources"}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {chunks === null && <p className="text-xs text-dust">Loading…</p>}
          {chunks !== null && chunks.length === 0 && (
            <p className="text-xs text-dust">No source records.</p>
          )}
          {(chunks ?? []).map((c) => (
            <blockquote
              key={c.id}
              className="rounded-lg border-l-2 border-blue/30 bg-transparent px-3 py-2"
            >
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-dust/80">
                Source ·{" "}
                <Link
                  to={`/documents/${c.document_id}?page=${c.page_number}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue hover:underline"
                >
                  {locatorLabel(c.source_type, c.page_number)}
                </Link>
              </p>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-dust">
                {c.content}
              </p>
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}
