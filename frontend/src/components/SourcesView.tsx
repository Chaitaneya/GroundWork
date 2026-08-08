import { useState } from "react";
import type { Chunk } from "../api";
import { locatorLabel, youtubeId, youtubeWatchUrl } from "../format";

/** A video passage's timestamp, linked to that moment on YouTube. */
function VideoLocator({ chunk }: { chunk: Chunk }) {
  const label = `video ${locatorLabel("youtube", chunk.page_number)}`;
  const videoId = youtubeId(chunk.source_url);
  if (!videoId) return <>{label}</>;
  return (
    <a
      href={youtubeWatchUrl(videoId, chunk.page_number)}
      target="_blank"
      rel="noreferrer"
      className="text-blue hover:underline"
    >
      {label}
    </a>
  );
}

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
                {c.source_type === "youtube" ? (
                  // A video citation is worth following — link it to the moment.
                  <VideoLocator chunk={c} />
                ) : (
                  `page ${c.page_number}`
                )}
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
