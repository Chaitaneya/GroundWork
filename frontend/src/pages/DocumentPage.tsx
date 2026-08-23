import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { chatWithDocument, fetchDocumentFileUrl, getDocument, type Document } from "../api";
import Button from "../components/Button";
import ChatPanel from "../components/ChatPanel";
import Skeleton from "../components/Skeleton";
import { ArrowLeftIcon } from "../components/icons";
import { youtubeEmbedUrl, youtubeId } from "../format";

export default function DocumentPage() {
  const { documentId } = useParams();
  const id = Number(documentId);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // A citation link (SourcesView, ChatPanel) opens this document at
  // ?page=N — a page number for PDFs, a start-second for video. Number(null)
  // is 0, not NaN, so the raw string must be checked before converting —
  // otherwise a missing param reads as an explicit "page=0".
  const rawPageParam = searchParams.get("page");
  const pageParam = Number(rawPageParam);
  const hasPageParam = rawPageParam !== null && Number.isFinite(pageParam) && pageParam >= 0;

  const [doc, setDoc] = useState<Document | null>(null);
  const [rawFileUrl, setRawFileUrl] = useState<string | null>(null);
  const [rawFileFailed, setRawFileFailed] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);

  // Video sources only: which second the player should start at. Bumping this
  // remounts the iframe (via key), which is how you seek without pulling in
  // YouTube's JS player API.
  const [startAt, setStartAt] = useState(() => (hasPageParam ? pageParam : 0));
  // The route doesn't remount when only the query string changes, so a
  // second citation click to a different second on an already-open video
  // needs this to re-sync startAt explicitly.
  useEffect(() => {
    if (hasPageParam) setStartAt(pageParam);
  }, [pageParam, hasPageParam]);

  const isVideo = doc?.source_type === "youtube";
  const videoId = isVideo ? youtubeId(doc?.source_url ?? null) : null;
  const pdfSrc = fileUrl ? (hasPageParam ? `${fileUrl}#page=${pageParam}` : fileUrl) : null;

  useEffect(() => {
    getDocument(id).then(setDoc).catch((e: Error) => setViewerError(e.message));
  }, [id]);

  // Fires in parallel with the metadata fetch above instead of waiting for
  // it — the file endpoint only needs the id, so there's no reason to pay
  // two round trips back-to-back. A video document has no stored file and
  // will 404 here; that's expected, so we just note it happened and decide
  // whether it's a real error below, once we know the document's type.
  //
  // Owns the blob's whole lifecycle — creates it here and revokes it here,
  // nowhere else. Splitting "create" and "revoke" across two different
  // effects breaks under StrictMode's dev double-invoke: the cleanup from
  // the first (discarded) run would revoke the URL the second run is still
  // using, since object URLs aren't scoped per-effect-instance.
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    fetchDocumentFileUrl(id)
      .then((u) => {
        if (cancelled) {
          URL.revokeObjectURL(u);
          return;
        }
        url = u;
        setRawFileUrl(u);
      })
      .catch(() => {
        if (!cancelled) setRawFileFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  useEffect(() => {
    if (!doc || doc.source_type === "youtube") return;
    if (rawFileFailed) {
      setViewerError("Original file is not available — re-upload it.");
      return;
    }
    if (!rawFileUrl) return;
    // Only reads rawFileUrl — the effect above owns revoking it, so this
    // one never does (see its comment for why that split matters).
    if (doc.original_filename.toLowerCase().endsWith(".pdf")) {
      setFileUrl(rawFileUrl);
      return;
    }
    let cancelled = false;
    fetch(rawFileUrl)
      .then((r) => r.text())
      .then((text) => {
        if (!cancelled) setFileText(text);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, rawFileUrl, rawFileFailed]);

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col lg:h-[calc(100vh-7rem)]">
      {/* page header with a clear way back */}
      <div className="mb-3 flex items-center gap-3">
        <Button
          variant="quiet"
          onClick={() => (doc ? navigate(`/topics/${doc.topic_id}`) : navigate(-1))}
          className="flex shrink-0 items-center gap-1.5 !py-1.5 !text-[13px]"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back
        </Button>
        {doc ? (
          <p className="min-w-0 truncate font-display text-lg font-semibold text-ink">
            {doc.title}
          </p>
        ) : (
          <Skeleton className="h-5 w-48" />
        )}
        {doc && (
          <span className="ml-auto shrink-0 font-mono text-xs text-dust/80">
            {isVideo
              ? `${doc.page_count} segment${doc.page_count === 1 ? "" : "s"}`
              : `${doc.page_count} page${doc.page_count === 1 ? "" : "s"}`}
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      {/* viewer */}
      <section className="card flex min-h-0 flex-1 flex-col overflow-hidden !rounded-2xl">
        <div className="min-h-64 flex-1 bg-[#EAEEF3]">
          {!doc && !viewerError && (
            <div className="space-y-3 p-6">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className={`h-3.5 ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
              ))}
            </div>
          )}
          {viewerError && <p className="p-6 text-sm text-dust">{viewerError}</p>}
          {videoId && (
            <iframe
              key={startAt}
              src={youtubeEmbedUrl(videoId, startAt)}
              title={doc?.title ?? "Video"}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
              allowFullScreen
              className="h-full w-full"
            />
          )}
          {isVideo && !videoId && (
            <p className="p-6 text-sm text-dust">
              Couldn't read a video id from this link, but its transcript is still
              searchable — ask about it on the right.
            </p>
          )}
          {/* #page=N is fragment-only, so a plain src update won't re-navigate
              an already-loaded PDF viewer — force a remount via key, same
              trick as the video iframe's key={startAt} above. */}
          {pdfSrc && <iframe key={pdfSrc} src={pdfSrc} title="Document" className="h-full w-full" />}
          {fileText !== null && (
            <div className="h-full overflow-y-auto p-5">
              <pre className="font-sans text-sm leading-relaxed whitespace-pre-wrap text-chalk">
                {fileText}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* chat */}
      <ChatPanel
        className="lg:w-[380px]"
        title={isVideo ? "Ask this video" : "Ask this document"}
        subtitle={
          isVideo
            ? "Answers come only from this transcript — tap a timestamp to jump there."
            : "Answers come only from this file, with page references."
        }
        placeholder={isVideo ? "Ask anything about this video" : "Ask anything about this file"}
        emptyHint={
          isVideo
            ? 'Try: "Summarize this lecture" or "What does it say about the key idea?"'
            : 'Try: "Summarize this document" or "Explain the hardest concept here simply."'
        }
        thinkingText={isVideo ? "Reading the transcript…" : "Reading the document…"}
        onSend={(question, history) => chatWithDocument(id, question, history)}
        onVideoSeek={isVideo ? setStartAt : undefined}
      />
      </div>
    </div>
  );
}
