import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { chatWithDocument, fetchDocumentFileUrl, getDocument, type Document } from "../api";
import Button from "../components/Button";
import ChatPanel from "../components/ChatPanel";
import Skeleton from "../components/Skeleton";
import { youtubeEmbedUrl, youtubeId } from "../format";

export default function DocumentPage() {
  const { documentId } = useParams();
  const id = Number(documentId);
  const navigate = useNavigate();

  const [doc, setDoc] = useState<Document | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);

  // Video sources only: which second the player should start at. Bumping this
  // remounts the iframe (via key), which is how you seek without pulling in
  // YouTube's JS player API.
  const [startAt, setStartAt] = useState(0);

  const isVideo = doc?.source_type === "youtube";
  const videoId = isVideo ? youtubeId(doc?.source_url ?? null) : null;

  useEffect(() => {
    getDocument(id).then(setDoc).catch((e: Error) => setViewerError(e.message));
  }, [id]);

  useEffect(() => {
    // A video has no stored file — it plays straight from YouTube.
    if (!doc || doc.source_type === "youtube") return;
    let url: string | null = null;
    fetchDocumentFileUrl(id)
      .then(async (u) => {
        if (doc.original_filename.toLowerCase().endsWith(".pdf")) {
          url = u;
          setFileUrl(u);
        } else {
          setFileText(await (await fetch(u)).text());
          URL.revokeObjectURL(u);
        }
      })
      .catch((e: Error) => setViewerError(e.message));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, id]);

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col lg:h-[calc(100vh-7rem)]">
      {/* page header with a clear way back */}
      <div className="mb-3 flex items-center gap-3">
        <Button
          variant="quiet"
          onClick={() => (doc ? navigate(`/topics/${doc.topic_id}`) : navigate(-1))}
          className="shrink-0 !py-1.5 !text-[13px]"
        >
          ← Back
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
          {fileUrl && <iframe src={fileUrl} title="Document" className="h-full w-full" />}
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
