import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeftIcon, XIcon } from "../components/icons";
import { useParams } from "react-router-dom";
import { getCached } from "../cache";
import Button from "../components/Button";
import ChatPanel from "../components/ChatPanel";
import EmptyState from "../components/EmptyState";
import FlashcardsSection from "../components/FlashcardsSection";
import NotesSection from "../components/NotesSection";
import QuizzesSection from "../components/QuizzesSection";
import Skeleton from "../components/Skeleton";
import { useToast } from "../components/Toast";
import {
  addYouTube,
  ApiError,
  chatWithTopic,
  deleteDocument,
  getTopic,
  listDocuments,
  uploadDocument,
  type Document,
  type Topic,
} from "../api";

function StatusBadge({ status }: { status: Document["status"] }) {
  const styles = {
    processing: "bg-blue/10 text-blue",
    ready: "bg-[#1A7F37]/12 text-[#1A7F37]",
    failed: "bg-rule/20 text-[#B4231F]",
  }[status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles}`}>
      {status === "processing" ? "processing…" : status}
    </span>
  );
}

const TABS = ["Documents", "Notes", "Flashcards", "Quizzes", "Chat"] as const;
type Tab = (typeof TABS)[number];

export default function TopicPage() {
  const { topicId } = useParams();
  const id = Number(topicId);
  const toast = useToast();

  const [tab, setTab] = useState<Tab>("Documents");
  const [topic, setTopic] = useState<Topic | null>(null);
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [addingVideo, setAddingVideo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refreshDocuments = useCallback(
    () => listDocuments(id).then(setDocuments).catch((e: Error) => setError(e.message)),
    [id],
  );

  useEffect(() => {
    getCached(`topic:${id}`, () => getTopic(id)).then(setTopic).catch((e: Error) => setError(e.message));
    refreshDocuments();
  }, [id, refreshDocuments]);

  // While any document is processing, poll the list every 2s so its badge
  // flips to ready/failed without a manual refresh.
  useEffect(() => {
    if (!documents?.some((d) => d.status === "processing")) return;
    const timer = setInterval(refreshDocuments, 2000);
    return () => clearInterval(timer);
  }, [documents, refreshDocuments]);

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadDocument(id, file);
      if (fileInput.current) fileInput.current.value = "";
      await refreshDocuments();
      toast.success(`Uploaded "${file.name}" — processing…`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not reach the server");
    } finally {
      setUploading(false);
    }
  }

  async function onAddVideo(e: FormEvent) {
    e.preventDefault();
    const url = videoUrl.trim();
    if (!url) return;
    setAddingVideo(true);
    try {
      await addYouTube(id, url);
      setVideoUrl("");
      await refreshDocuments();
      toast.success("Video added — fetching its transcript…");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not reach the server");
    } finally {
      setAddingVideo(false);
    }
  }

  async function onDelete(docId: number) {
    if (!confirm("Delete this document?")) return;
    try {
      await deleteDocument(docId);
      await refreshDocuments();
      toast.success("Document deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete this document");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        {topic ? (
          <>
            <Button
              variant="quiet"
              href={`/subjects/${topic.subject_id}`}
              className="flex items-center gap-1.5 !py-1.5 !text-[13px]"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
              Back to subject
            </Button>
            <h2 className="mt-2 text-2xl font-bold text-ink">{topic.name}</h2>
            {topic.description && <p className="mt-1 text-dust">{topic.description}</p>}
          </>
        ) : (
          <>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-3 h-7 w-56" />
          </>
        )}
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-edge [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-t-lg px-4 py-2 text-sm font-medium ${
              tab === t
                ? "border border-b-0 border-edge bg-lamp text-blue"
                : "text-dust hover:text-ink"
            }`}
          >
            {t}
          </button>
        ))}
      </nav>

      {/* Every tab stays mounted once visited — switching away just hides it
          (matches the Documents section below), so its data fetch runs once
          per page visit instead of refiring on every tab click. */}
      <div className={tab === "Notes" ? "" : "hidden"}>
        <NotesSection topicId={id} />
      </div>
      <div className={tab === "Flashcards" ? "" : "hidden"}>
        <FlashcardsSection topicId={id} topicName={topic?.name ?? "flashcards"} />
      </div>
      <div className={tab === "Quizzes" ? "" : "hidden"}>
        <QuizzesSection topicId={id} />
      </div>
      <div className={tab === "Chat" ? "h-[32rem]" : "hidden"}>
        <ChatPanel
          className="h-full"
          title="Ask this topic"
          subtitle="Answers draw from every source in this topic — files and videos alike."
          placeholder="Ask anything about this topic"
          emptyHint='Try: "What are the key ideas across my sources?" or "How do the video and the reading connect?"'
          thinkingText="Searching your material…"
          onSend={(question, history) => chatWithTopic(id, question, history)}
        />
      </div>

      <section className={tab === "Documents" ? "" : "hidden"}>
        <h3 className="mb-4 text-lg font-semibold text-ink">Reading material</h3>

        <form onSubmit={onUpload} className="card mb-4 flex flex-wrap items-center gap-3 p-4">
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.txt,.md"
            required
            className="text-sm text-dust file:mr-3 file:rounded-lg file:border-0 file:bg-[#E4E9F0] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-blue hover:file:bg-[#DDE3EB]"
          />
          <Button type="submit" disabled={uploading} className="!py-1.5 !text-[13px]">
            {uploading ? "Uploading…" : "Upload"}
          </Button>
          <span className="text-xs text-dust/80">PDF, TXT, or MD · max 25 MB</span>
        </form>

        <form onSubmit={onAddVideo} className="card mb-4 flex flex-wrap items-center gap-3 p-4">
          <input
            type="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=…"
            required
            className="min-w-0 flex-1 rounded-lg border border-edge bg-lamp px-3 py-1.5 text-sm text-ink placeholder:text-dust/70 focus:border-blue/60 focus:outline-none"
          />
          <Button type="submit" disabled={addingVideo} className="!py-1.5 !text-[13px]">
            {addingVideo ? "Adding…" : "Add video"}
          </Button>
          <span className="w-full text-xs text-dust/80">
            A YouTube lecture — its transcript joins this topic's material, cited by timestamp.
            Needs captions available.
          </span>
          <span className="w-full text-xs text-dust/80">
            Heads up: YouTube blocks this hosted server's IP, so video ingestion often fails
            here — PDFs and text work reliably either way. It works fine self-hosted with your
            own proxy;{" "}
            <a
              href="https://github.com/Chaitaneya/GroundWork"
              target="_blank"
              rel="noreferrer"
              className="text-blue hover:underline"
            >
              grab the code on GitHub
            </a>{" "}
            if you want to run it yourself.
          </span>
        </form>
        {error && <p className="mb-3 text-sm text-[#B4231F]">{error}</p>}

        {documents === null && (
          <ul className="space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="card px-4 py-3">
                <Skeleton className="h-4 w-2/3 max-w-xs" />
                <Skeleton className="mt-2 h-3 w-1/3 max-w-40" />
              </li>
            ))}
          </ul>
        )}
        {documents !== null && documents.length === 0 && (
          <EmptyState message="No documents yet — upload the reading material for this topic." />
        )}

        <ul className="space-y-2">
          {(documents ?? []).map((d) => (
            <li key={d.id} className="card card-interactive">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {d.title}
                    {d.source_type === "youtube" && (
                      <span className="rounded-full bg-blue/10 px-2 py-0.5 font-mono text-[10px] tracking-wide text-blue uppercase">
                        Video
                      </span>
                    )}
                    <StatusBadge status={d.status} />
                  </p>
                  <p className="truncate text-xs text-dust">
                    {d.source_type === "youtube" && d.source_url ? (
                      <a
                        href={d.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:text-blue hover:underline"
                      >
                        {d.source_url}
                      </a>
                    ) : (
                      d.original_filename
                    )}
                    {d.status === "ready" &&
                      (d.source_type === "youtube"
                        ? ` · ${d.page_count} transcript segment${d.page_count === 1 ? "" : "s"}`
                        : ` · ${d.page_count} page${d.page_count === 1 ? "" : "s"}`)}
                  </p>
                  {d.status === "failed" && d.error && (
                    <p className="mt-1 text-sm text-[#B4231F]">{d.error}</p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {d.status === "ready" && (
                    <Button href={`/documents/${d.id}`} variant="quiet" className="!px-3 !py-1 !text-[13px]">
                      Open
                    </Button>
                  )}
                  <Button variant="icon" danger onClick={() => onDelete(d.id)} title="Delete document">
                    <XIcon className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
