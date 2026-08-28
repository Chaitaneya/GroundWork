import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  addYouTube,
  ApiError,
  createSubject,
  createTopic,
  listSubjects,
  listTopics,
  uploadDocument,
  type Subject,
  type Topic,
} from "../api";
import { getCached, invalidate } from "../cache";
import ComboBox from "./ComboBox";
import { useToast } from "./Toast";

interface QuickAddContextValue {
  open: (opts?: { subjectId?: number }) => void;
}

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

export function useQuickAdd(): QuickAddContextValue {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error("useQuickAdd must be used inside <QuickAddProvider>");
  return ctx;
}

type Mode = "file" | "video";

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectText, setSubjectText] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);

  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicText, setTopicText] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  function resetForm(preset?: { subjectId?: number }) {
    setMode("file");
    setFile(null);
    setVideoUrl("");
    setSubjectText("");
    setSelectedSubject(null);
    setTopics([]);
    setTopicText("");
    setSelectedTopic(null);
    setSubmitting(false);

    getCached("subjects", listSubjects)
      .then((all) => {
        setSubjects(all);
        const preselected = preset?.subjectId ? all.find((s) => s.id === preset.subjectId) : null;
        if (preselected) {
          setSelectedSubject(preselected);
          setSubjectText(preselected.name);
        }
      })
      .catch(() => setSubjects([]));
  }

  function open(opts?: { subjectId?: number }) {
    resetForm(opts);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  // A subject picked (not typed fresh) loads its real topics; typing a new
  // subject name clears the topic list, which is what makes ComboBox fall
  // into create-only mode for Topic automatically.
  function onSelectSubject(subject: Subject) {
    setSelectedSubject(subject);
    setSubjectText(subject.name);
    setSelectedTopic(null);
    setTopicText("");
    getCached(`topics:${subject.id}`, () => listTopics(subject.id))
      .then(setTopics)
      .catch(() => setTopics([]));
  }

  function onSubjectTextChange(text: string) {
    setSubjectText(text);
    setSelectedSubject(null);
    setSelectedTopic(null);
    setTopicText("");
    setTopics([]);
  }

  function onCreateSubjectDraft(name: string) {
    // Not created yet — just commits the combobox to "this will be a new
    // subject named X" and clears the topic field, same as typing does.
    setSubjectText(name);
    setSelectedSubject(null);
    setSelectedTopic(null);
    setTopicText("");
    setTopics([]);
  }

  function onSelectTopic(topic: Topic) {
    setSelectedTopic(topic);
    setTopicText(topic.name);
  }

  function onCreateTopicDraft(name: string) {
    setTopicText(name);
    setSelectedTopic(null);
  }

  const hasSource = mode === "file" ? file !== null : videoUrl.trim().length >= 5;
  const canSubmit = hasSource && subjectText.trim() !== "" && topicText.trim() !== "" && !submitting;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);

    let subjectId: number;
    let createdSubjectName: string | null = null;
    try {
      if (selectedSubject) {
        subjectId = selectedSubject.id;
      } else {
        const created = await createSubject(subjectText.trim(), "");
        subjectId = created.id;
        createdSubjectName = created.name;
        invalidate("subjects");
      }
    } catch (err) {
      toast.error(errorMessage(err, "Could not create that subject"));
      setSubmitting(false);
      return;
    }

    let topicId: number;
    try {
      if (selectedTopic) {
        topicId = selectedTopic.id;
      } else {
        const created = await createTopic(subjectId, topicText.trim(), "");
        topicId = created.id;
        invalidate(`topics:${subjectId}`);
        invalidate("subjects");
        invalidate("dashboard");
      }
    } catch (err) {
      const prefix = createdSubjectName ? `Created "${createdSubjectName}", but ` : "";
      toast.error(`${prefix}${errorMessage(err, "couldn't create the topic").replace(/^./, (c) => c.toLowerCase())}`);
      setSubmitting(false);
      return;
    }

    try {
      if (mode === "file" && file) {
        await uploadDocument(topicId, file);
      } else {
        await addYouTube(topicId, videoUrl.trim());
      }
      toast.success("Added — processing…");
    } catch (err) {
      toast.error(
        `Topic ready, but couldn't add the ${mode === "file" ? "file" : "video"}: ${errorMessage(err, "something went wrong")}`,
      );
      // Subject + topic are real either way — still worth landing there.
    }

    close();
    navigate(`/topics/${topicId}`);
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  return (
    <QuickAddContext.Provider value={{ open }}>
      {children}
      <dialog
        ref={dialogRef}
        onClose={close}
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
        onCancel={close}
        className="qa-dialog m-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-edge bg-lamp p-0 text-ink shadow-[var(--sh-3)] backdrop:bg-ink/25 backdrop:backdrop-blur-sm"
      >
        <form onSubmit={onSubmit} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-edge px-5 py-4">
            <div>
              <p className="font-display text-lg font-semibold text-ink">Add material</p>
              <p className="text-xs text-dust/80">A file or a video — pick or create where it lives.</p>
            </div>
            <button
              type="button"
              onClick={close}
              className="btn-icon"
              aria-label="Close"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            <div className="flex gap-1.5 rounded-[10px] bg-desk p-1">
              {(["file", "video"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 rounded-[8px] py-1.5 text-[13px] font-medium transition-colors ${
                    mode === m ? "bg-lamp text-blue shadow-[var(--sh-1)]" : "text-dust hover:text-chalk"
                  }`}
                >
                  {m === "file" ? "File" : "YouTube link"}
                </button>
              ))}
            </div>

            {mode === "file" ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-[12px] border-2 border-dashed px-4 py-7 text-center transition-colors ${
                  dragOver ? "border-blue/60 bg-blue/5" : "border-edge hover:border-blue/30"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7 text-dust/60">
                  <path d="M12 3v13m0-13 4 4m-4-4-4 4" />
                  <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                </svg>
                <p className="text-sm text-chalk">
                  {file ? <span className="font-medium text-ink">{file.name}</span> : "Drop a PDF, TXT, or MD — or click to choose"}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=…"
                  className="w-full rounded-[10px] border border-edge bg-lamp px-3 py-2.5 text-[14px] text-ink placeholder:text-dust/70 focus:border-blue/60 focus:outline-none"
                />
                <p className="text-xs text-dust/80">
                  Heads up: YouTube blocks this hosted server's IP, so video ingestion often
                  fails here — it works fine self-hosted.{" "}
                  <a
                    href="https://github.com/Chaitaneya/GroundWork"
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue hover:underline"
                  >
                    Source on GitHub
                  </a>
                  .
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-chalk">Subject</span>
                <ComboBox
                  items={subjects}
                  getLabel={(s) => s.name}
                  getKey={(s) => s.id}
                  value={subjectText}
                  onChange={onSubjectTextChange}
                  onSelect={onSelectSubject}
                  onCreate={onCreateSubjectDraft}
                  placeholder="Pick or type new…"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-chalk">Topic</span>
                <ComboBox
                  items={topics}
                  getLabel={(t) => t.name}
                  getKey={(t) => t.id}
                  value={topicText}
                  onChange={(text) => {
                    setTopicText(text);
                    setSelectedTopic(null);
                  }}
                  onSelect={onSelectTopic}
                  onCreate={onCreateTopicDraft}
                  placeholder="Pick or type new…"
                  disabled={subjectText.trim() === ""}
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-edge px-5 py-4">
            <button type="button" onClick={close} className="btn-quiet">
              Cancel
            </button>
            <button type="submit" disabled={!canSubmit} className="btn-marker">
              {submitting ? "Adding…" : "Add"}
            </button>
          </div>
        </form>
      </dialog>
    </QuickAddContext.Provider>
  );
}
