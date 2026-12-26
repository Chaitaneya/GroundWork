import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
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
import { useBackdrop } from "./backdrop";
import ComboBox from "./ComboBox";
import Field from "./Field";
import { FileIcon, XIcon } from "./icons";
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
      toast.error(errorMessage(err, "The subject didn’t save. Try again."));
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
      const saved = createdSubjectName ? `We saved the subject ${createdSubjectName}. The topic didn’t save: ` : "";
      toast.error(`${saved}${errorMessage(err, "try again.")}`);
      setSubmitting(false);
      return;
    }

    try {
      if (mode === "file" && file) {
        await uploadDocument(topicId, file);
      } else {
        await addYouTube(topicId, videoUrl.trim());
      }
      toast.success("Added. We’re reading it now.");
    } catch (err) {
      toast.error(`The topic is ready, but the ${mode} isn’t in it: ${errorMessage(err, "it didn’t go through. Add it again here.")}`);
      // The subject and topic exist either way, so go there.
    }

    close();
    navigate(`/topics/${topicId}`);
  }

  function onDrop(e: React.DragEvent) {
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
        aria-labelledby="add-title"
        onClose={close}
        {...useBackdrop(close)}
        className="dialog"
      >
        <form onSubmit={onSubmit} className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <h2 id="add-title" className="text-[1.75rem] leading-[1.08] font-bold tracking-[-0.035em]">
              What are you learning from?
            </h2>
            <button type="button" onClick={close} className="btn-icon -mt-1.5 -mr-2" aria-label="Close">
              <XIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="segments mt-5" role="group" aria-label="Kind of material" style={{ "--n": 2, "--i": mode === "file" ? 0 : 1 } as CSSProperties}>
            {(["file", "video"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className="segment">
                {m === "file" ? "A file" : "A YouTube video"}
              </button>
            ))}
          </div>

          <div className="mt-3 min-h-32">
            {mode === "file" ? (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-box px-5 text-center transition-[background-color,box-shadow] duration-200 has-[:focus-visible]:outline-[2.5px] has-[:focus-visible]:outline-ink ${
                  dragOver ? "bg-sheet shadow-[inset_0_0_0_2px_var(--color-ink)]" : "bg-well hover:shadow-[inset_0_0_0_1px_var(--color-line)]"
                }`}
              >
                <FileIcon className="h-6 w-6 text-quiet" />
                <span className="max-w-full truncate text-ui font-semibold text-ink">{file ? file.name : "Choose a file, or drop it here"}</span>
                <span className="text-note text-quiet">{file ? "Tap to pick another" : "PDF, TXT or MD, up to 25 MB"}</span>
                <input type="file" accept=".pdf,.txt,.md" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            ) : (
              <div className="pt-1">
                <input type="url" autoFocus value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://youtube.com/watch?v=" aria-label="Video link" className="field" />
                <p className="mt-2.5 text-note text-quiet">
                  The video needs captions. YouTube blocks many servers, so a video can fail here. It works when you{" "}
                  <a href="https://github.com/Chaitaneya/GroundWork" target="_blank" rel="noreferrer" className="link">
                    run GroundWork yourself
                  </a>
                  .
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Subject">
              <ComboBox
                items={subjects}
                getLabel={(s) => s.name}
                getKey={(s) => s.id}
                value={subjectText}
                onChange={onSubjectTextChange}
                onSelect={onSelectSubject}
                onCreate={onCreateSubjectDraft}
                placeholder="Pick one or name it"
              />
            </Field>
            <Field label="Topic">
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
                placeholder="Pick one or name it"
                disabled={subjectText.trim() === ""}
              />
            </Field>
          </div>

          <button type="submit" disabled={!canSubmit} className="btn btn-primary mt-6 w-full">
            {submitting ? "Adding" : "Add to my library"}
          </button>
        </form>
      </dialog>
    </QuickAddContext.Provider>
  );
}
