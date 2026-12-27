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
  uploadProblem,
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

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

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
  // Shown in the box. A toast would sit behind it, in the dark.
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      dialog.focus(); // or the browser rings the close button
    }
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
    setError("");

    getCached("subjects", listSubjects)
      .then((all) => {
        setSubjects(all);
        const preselected = preset?.subjectId ? all.find((s) => s.id === preset.subjectId) : null;
        if (preselected) onSelectSubject(preselected);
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

  // A subject you have brings its topics. A new one has none yet, and ComboBox
  // then only offers to create one.
  const wanted = useRef<number | null>(null);
  function takeSubject(text: string, subject: Subject | null) {
    setSubjectText(text);
    setSelectedSubject(subject);
    setSelectedTopic(null);
    setTopicText("");
    setTopics([]);
    wanted.current = subject?.id ?? null;
    if (!subject) return;
    getCached(`topics:${subject.id}`, () => listTopics(subject.id))
      .then((all) => wanted.current === subject.id && setTopics(all))
      .catch(() => {});
  }
  const onSelectSubject = (subject: Subject) => takeSubject(subject.name, subject);
  // Typing the name of one you have counts as picking it.
  const onSubjectText = (text: string) => takeSubject(text, subjects.find((s) => sameName(s.name, text)) ?? null);

  function onTopicText(text: string) {
    setTopicText(text);
    setSelectedTopic(null);
  }
  function onSelectTopic(topic: Topic) {
    setTopicText(topic.name);
    setSelectedTopic(topic);
  }

  const hasSource = mode === "file" ? file !== null : videoUrl.trim().length >= 5;
  const canSubmit = hasSource && subjectText.trim() !== "" && topicText.trim() !== "" && !submitting;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError("");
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
        // If the next step fails, a second try finds it.
        setSubjects((all) => [...all, created]);
        setSelectedSubject(created);
      }
    } catch (err) {
      setError(errorMessage(err, "The subject didn’t save. Try again."));
      setSubmitting(false);
      return;
    }

    let topicId: number;
    try {
      const known = selectedTopic ?? topics.find((t) => sameName(t.name, topicText));
      if (known) {
        topicId = known.id;
      } else {
        const created = await createTopic(subjectId, topicText.trim(), "");
        topicId = created.id;
        invalidate(`topics:${subjectId}`);
        invalidate("subjects");
        invalidate("dashboard");
      }
    } catch (err) {
      const saved = createdSubjectName ? `We saved the subject ${createdSubjectName}. The topic didn’t save: ` : "";
      setError(`${saved}${errorMessage(err, "try again.")}`);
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
    // You may be on that page already. This tells it to look again.
    navigate(`/topics/${topicId}`, { state: { added: Date.now() } });
  }

  function choose(picked?: File) {
    const problem = picked && uploadProblem(picked);
    setError(problem ?? "");
    if (picked && !problem) setFile(picked);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    choose(e.dataTransfer.files?.[0]);
  }

  return (
    <QuickAddContext.Provider value={{ open }}>
      {children}
      <dialog
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby="add-title"
        onClose={close}
        {...useBackdrop(close)}
        className="dialog"
      >
        <form onSubmit={onSubmit} className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <h2 id="add-title" className="title !text-[1.625rem]">
              What are you learning from?
            </h2>
            <button type="button" onClick={close} className="btn-icon -mt-1.5 -mr-3.5" aria-label="Close">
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
                <input type="file" accept=".pdf,.txt,.md" className="sr-only" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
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

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Subject">
              <ComboBox
                items={subjects}
                getLabel={(s) => s.name}
                getKey={(s) => s.id}
                value={subjectText}
                onChange={onSubjectText}
                onSelect={onSelectSubject}
                onCreate={onSubjectText}
                placeholder="Pick one or name it"
              />
            </Field>
            <Field label="Topic">
              <ComboBox
                items={topics}
                getLabel={(t) => t.name}
                getKey={(t) => t.id}
                value={topicText}
                onChange={onTopicText}
                onSelect={onSelectTopic}
                onCreate={onTopicText}
                placeholder="Pick one or name it"
                disabled={subjectText.trim() === ""}
              />
            </Field>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-ui text-bad">
              {error}
            </p>
          )}
          <button type="submit" disabled={!canSubmit} className="btn btn-primary mt-6 w-full">
            {submitting ? "Adding" : "Add to my library"}
          </button>
        </form>
      </dialog>
    </QuickAddContext.Provider>
  );
}
