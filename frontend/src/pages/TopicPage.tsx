import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { addYouTube, ApiError, chatWithTopic, deleteDocument, getSubject, getTopic, listDocuments, uploadDocument, type Document, type Topic } from "../api";
import { Reading } from "../brand";
import { getCached } from "../cache";
import Button from "../components/Button";
import ChatPanel from "../components/ChatPanel";
import FlashcardsSection from "../components/FlashcardsSection";
import { ArrowLeftIcon, PlusIcon, XIcon } from "../components/icons";
import NotesSection from "../components/NotesSection";
import QuizzesSection from "../components/QuizzesSection";
import Skeleton from "../components/Skeleton";
import { useToast } from "../components/Toast";
import { openAt } from "../find";
import { locatorLabel } from "../format";
import { useTitle } from "../title";

const TABS = [
  { id: "files", label: "Files" },
  { id: "notes", label: "Notes" },
  { id: "cards", label: "Cards" },
  { id: "quizzes", label: "Quizzes" },
  { id: "ask", label: "Ask" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const problem = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function FileRow({ doc, onDelete }: { doc: Document; onDelete: () => void }) {
  const about =
    doc.status === "processing"
      ? "Reading it now"
      : doc.status === "failed"
        ? null
        : doc.source_type === "youtube"
          ? "YouTube video"
          : doc.source_type === "text"
            ? "Text file"
            : `${doc.page_count} ${doc.page_count === 1 ? "page" : "pages"}`;
  const name = (
    <>
      <span className="block truncate font-semibold text-ink">{doc.title}</span>
      {about && <span className="block text-ui text-quiet">{about}</span>}
    </>
  );
  return (
    <li className="group relative flex items-center gap-4 px-6 py-4 transition-colors has-[a:hover]:bg-well/45">
      {doc.status === "ready" ? (
        <Link to={`/documents/${doc.id}`} className="min-w-0 flex-1 after:absolute after:inset-0">
          {name}
        </Link>
      ) : (
        <div className="min-w-0 flex-1">
          {name}
          {doc.status === "failed" && <p className="mt-1 max-w-[60ch] text-ui text-bad">{doc.error ?? "We couldn’t read this file."}</p>}
        </div>
      )}
      {doc.status === "processing" && <Reading />}
      <Button variant="icon" danger onClick={onDelete} aria-label={`Delete ${doc.title}`} title="Delete" className="!relative -mr-4">
        <XIcon className="h-4 w-4" />
      </Button>
    </li>
  );
}

/** Upload, or add a video. */
function AddFiles({ topicId, onAdded }: { topicId: number; onAdded: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [video, setVideo] = useState("");

  async function upload(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    for (const file of files) {
      try {
        await uploadDocument(topicId, file);
        await onAdded();
      } catch (err) {
        toast.error(`${file.name}: ${problem(err, "the upload didn’t go through. Try again.")}`);
      }
    }
    setBusy(false);
  }

  async function addVideo(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await addYouTube(topicId, video.trim());
      setVideo("");
      await onAdded();
    } catch (err) {
      toast.error(problem(err, "The video didn’t go through. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`rounded-box p-6 transition-[background-color,box-shadow] duration-200 ${over ? "bg-sheet shadow-[inset_0_0_0_2px_var(--color-ink)]" : "shadow-[inset_0_0_0_1.5px_var(--color-line)]"}`}
      onDragOver={(e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void upload([...e.dataTransfer.files]);
      }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <label className={`btn btn-primary cursor-pointer has-[:focus-visible]:outline-[2.5px] has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ink ${busy ? "pointer-events-none opacity-40" : ""}`}>
          {busy ? "Adding" : "Add files"}
          <input
            type="file"
            multiple
            accept=".pdf,.txt,.md"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              void upload([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <p className="text-ui text-quiet">Or drop them here. PDF, TXT or MD, up to 25 MB each.</p>
      </div>
      <details className="mt-4 text-ui">
        <summary className="flex w-fit list-none items-center gap-1.5 font-medium text-ink [&::-webkit-details-marker]:hidden">
          <PlusIcon className="h-4 w-4 transition-transform duration-300 ease-quick [[open]>summary>&]:rotate-45" />
          Add a YouTube video
        </summary>
        <form onSubmit={addVideo} className="mt-3 flex max-w-xl gap-2">
          <input type="url" required value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://youtube.com/watch?v=" aria-label="Video link" className="field flex-1" />
          <Button type="submit" disabled={busy}>Add</Button>
        </form>
        <p className="mt-3 max-w-[62ch] text-note text-quiet">
          The video needs captions. YouTube blocks many servers, so a video can fail here. It works when you{" "}
          <a href="https://github.com/Chaitaneya/GroundWork" target="_blank" rel="noreferrer" className="link">
            run GroundWork yourself
          </a>
          .
        </p>
      </details>
    </div>
  );
}

export default function TopicPage() {
  const id = Number(useParams().topicId);
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  // The list you came from already knew the name. Show it at once.
  const from = useLocation().state as { topic?: Topic; subject?: string; added?: number } | null;
  const at = Math.max(0, TABS.findIndex((t) => t.id === params.get("tab")));
  const tab: Tab = TABS[at].id;
  // The tab lives in the address, so Back from a quiz returns to Quizzes.
  const open = (next: Tab) => setParams(next === "files" ? {} : { tab: next }, { replace: true, state: from });

  const [topic, setTopic] = useState<Topic | null>(from?.topic ?? null);
  useTitle(topic?.name);
  const [subject, setSubject] = useState<string | null>(from?.subject ?? null);
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => listDocuments(id).then(setDocuments).catch((e: Error) => setError(e.message)), [id]);
  useEffect(() => {
    getCached(`topic:${id}`, () => getTopic(id))
      .then((found) => {
        setTopic(found);
        return getCached(`subject:${found.subject_id}`, () => getSubject(found.subject_id)).then((s) => setSubject(s.name));
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(() => void refresh(), [refresh, from?.added]);

  // While the server reads a file, look again every two seconds.
  const waiting = documents?.some((d) => d.status === "processing") ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  // Load a tab the first time you open it, then keep it.
  const seen = useRef(new Set<Tab>());
  seen.current.add(tab);

  async function onDelete(doc: Document) {
    if (!confirm(`Delete “${doc.title}”? You can’t undo this.`)) return;
    try {
      await deleteDocument(doc.id);
      await refresh();
      toast.success("File deleted");
    } catch (err) {
      toast.error(problem(err, "The file didn’t get deleted. Try again."));
    }
  }

  return (
    <div>
      <div className="pt-2 pb-6">
        {/* The same lines while loading, so nothing moves when the words arrive. */}
        <Link to={topic ? `/subjects/${topic.subject_id}` : "/subjects"} className="inline-flex items-center gap-1.5 text-ui font-medium text-quiet transition-colors hover:text-ink">
          <ArrowLeftIcon className="-ml-0.5 h-4 w-4" />
          {subject ?? "All topics"}
        </Link>
        <h1 className="mt-3 title">{topic?.name ?? <Skeleton inline className="h-[0.7em] w-64 max-w-full" />}</h1>
        {topic?.description !== "" && <p className="mt-2 max-w-[60ch] text-body">{topic?.description ?? <Skeleton inline className="h-[0.7em] w-48" />}</p>}
      </div>

      <div role="tablist" aria-label="This topic" className="segments mb-3 max-w-[34rem]" style={{ "--n": TABS.length, "--i": at } as CSSProperties}>
        {TABS.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`topic-${t.id}`}
            aria-selected={i === at}
            aria-controls={`topic-panel-${t.id}`}
            tabIndex={i === at ? 0 : -1}
            onClick={() => open(t.id)}
            onKeyDown={(e) => {
              const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!by) return;
              const next = TABS[(at + by + TABS.length) % TABS.length];
              open(next.id);
              document.getElementById(`topic-${next.id}`)?.focus();
            }}
            className="segment"
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 text-ui text-bad">{error}</p>}

      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`topic-panel-${t.id}`} aria-labelledby={`topic-${t.id}`} hidden={t.id !== tab}>
          {t.id === "files" && (
            <div className="space-y-3">
              {documents === null && !error && (
                <div className="sheet divide-y divide-line px-6">
                  {[0, 1].map((i) => (
                    <div key={i} className="flex h-[4.8rem] items-center">
                      <Skeleton className="h-4 w-1/2 max-w-xs" />
                    </div>
                  ))}
                </div>
              )}
              {documents && documents.length > 0 && (
                <ul className="sheet divide-y divide-line overflow-hidden">
                  {documents.map((d) => (
                    <FileRow key={d.id} doc={d} onDelete={() => void onDelete(d)} />
                  ))}
                </ul>
              )}
              {documents?.length === 0 && (
                <p className="max-w-[56ch] py-3 text-lead">Add what you have to read. Cards, notes and quizzes come out of these files.</p>
              )}
              {(documents || error) && <AddFiles topicId={id} onAdded={refresh} />}
            </div>
          )}
          {t.id === "notes" && seen.current.has("notes") && <NotesSection topicId={id} />}
          {t.id === "cards" && seen.current.has("cards") && <FlashcardsSection topicId={id} topicName={topic?.name ?? "flashcards"} />}
          {t.id === "quizzes" && seen.current.has("quizzes") && <QuizzesSection topicId={id} />}
          {t.id === "ask" && (
            <div className="sheet flex h-[max(22rem,calc(100dvh-21.75rem))] md:h-[max(24rem,min(44rem,calc(100dvh-18.75rem)))] flex-col overflow-hidden">
              <ChatPanel
                title="Ask all your files at once."
                hint="Answers draw on everything in this topic, and link to the passages they came from."
                starters={["What are the main ideas?", "Where do they disagree?"]}
                placeholder="Ask about this topic"
                waiting="Searching your files"
                onSend={(question, history) => chatWithTopic(id, question, history)}
                link={(s) => (
                  <a
                    href={`/documents/${s.document_id}?page=${s.page_number}`}
                    target="_blank"
                    rel="noreferrer"
                    title={s.snippet}
                    onClick={() => openAt(s.document_id, s.page_number, s.snippet)}
                    className="chip"
                  >
                    {`${documents?.find((d) => d.id === s.document_id)?.title ?? "File"}, ${locatorLabel(s.source_type, s.page_number)}`}
                  </a>
                )}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
