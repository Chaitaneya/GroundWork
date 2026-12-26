import { useState } from "react";
import type { Chunk } from "../api";
import { locatorLabel } from "../format";
import { openAt } from "../find";
import { Reading } from "../brand";

/** The passages an AI-made item came from. Hidden until you ask for them. */
export default function SourcesView({ fetch }: { fetch: () => Promise<Chunk[]> }) {
  const [chunks, setChunks] = useState<Chunk[] | null>(null);
  const [open, setOpen] = useState(false);

  async function toggle() {
    setOpen(!open);
    if (!open && chunks === null) setChunks(await fetch());
  }

  return (
    <div>
      <button type="button" onClick={() => void toggle()} aria-expanded={open} className="link -my-1 py-1 text-note">
        {open ? "Hide the source" : "Where does this come from?"}
      </button>
      {open && (
        <div className="rise mt-3 space-y-3">
          {chunks === null && <Reading />}
          {chunks?.length === 0 && <p className="text-note text-quiet">No source on record.</p>}
          {chunks?.map((c) => (
            <figure key={c.id} className="rounded-box bg-well p-4">
              <blockquote className="font-doc text-ui leading-relaxed whitespace-pre-wrap text-ink">{c.content}</blockquote>
              <figcaption className="mt-3">
                <a href={`/documents/${c.document_id}?page=${c.page_number}`} target="_blank" rel="noreferrer" onClick={() => openAt(c.document_id, c.page_number, c.content)} className="chip">
                  {locatorLabel(c.source_type, c.page_number)}
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
