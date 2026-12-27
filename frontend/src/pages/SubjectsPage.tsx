import { useEffect, useState, type FormEvent } from "react";
import Button from "../components/Button";
import { PencilIcon, XIcon } from "../components/icons";
import { Link } from "react-router-dom";
import { getCached, invalidate } from "../cache";
import { useQuickAdd } from "../components/QuickAdd";
import Skeleton from "../components/Skeleton";
import { useToast } from "../components/Toast";
import {
  ApiError,
  createSubject,
  deleteSubject,
  listSubjects,
  updateSubject,
  type Subject,
} from "../api";
import { useTitle } from "../title";

interface Draft {
  id: number;
  name: string;
  description: string;
}

export default function SubjectsPage() {
  useTitle("Subjects");
  const toast = useToast();
  const quickAdd = useQuickAdd();
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null); // which card is being edited
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCached("subjects", listSubjects).then(setSubjects).catch((e: Error) => setError(e.message));
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const subject = await createSubject(name.trim(), description.trim());
      setSubjects((prev) => [...(prev ?? []), subject]);
      invalidate("subjects");
      setName("");
      setDescription("");
      toast.success(`Added ${subject.name}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  async function onDelete(id: number) {
    const removed = subjects?.find((s) => s.id === id) ?? null;
    if (!confirm(`Delete “${removed?.name}” and everything in it? You can’t undo this.`)) return;
    setSubjects((prev) => (prev ?? []).filter((s) => s.id !== id));
    try {
      await deleteSubject(id);
      invalidate("subjects");
      invalidate("dashboard");
      toast.success("Subject deleted");
    } catch (err) {
      setSubjects((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "This subject didn’t get deleted. Try again.");
    }
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setError(null);
    try {
      const updated = await updateSubject(draft.id, {
        name: draft.name.trim(),
        description: draft.description.trim(),
      });
      setSubjects((prev) =>
        (prev ?? []).map((s) =>
          // PATCH response doesn't recount topics; keep the count we had
          s.id === updated.id ? { ...updated, topic_count: s.topic_count } : s,
        ),
      );
      invalidate("subject"); // the list, and the page with its name on top
      invalidate("dashboard");
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  return (
    <div>
      <h1 className="pt-3 pb-6 title">Your subjects</h1>
      {error && <p role="alert" className="mb-3 text-ui text-bad">{error}</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {subjects === null &&
          !error &&
          [0, 1, 2].map((i) => (
            <li key={i} className="card min-h-44 p-6">
              <Skeleton className="h-5 w-3/5" />
              <Skeleton className="mt-3 h-4 w-4/5" />
            </li>
          ))}
        {(subjects ?? []).map((s) => (
          <li key={s.id} className="card card-interactive group relative flex min-h-44 flex-col p-6">
            {draft?.id === s.id ? (
              <form onSubmit={onSaveEdit} className="space-y-2">
                <input required maxLength={200} value={draft.name} aria-label="Subject name" onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="field" />
                <input maxLength={2000} placeholder="What it covers" aria-label="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className="field" />
                <div className="flex gap-2 pt-1">
                  <Button type="submit" className="btn-sm">Save</Button>
                  <Button variant="quiet" onClick={() => setDraft(null)} className="btn-sm">Cancel</Button>
                </div>
              </form>
            ) : (
              <>
                <Link to={`/subjects/${s.id}`} state={{ subject: s }} className="flex flex-1 flex-col after:absolute after:inset-0 after:rounded-box">
                  <h2 className="pr-20 title !text-[1.375rem]">{s.name}</h2>
                  {s.description && <p className="mt-1.5 line-clamp-2 text-ui">{s.description}</p>}
                  <p className="mt-auto pt-6 text-note font-medium text-quiet">
                    {s.topic_count} {s.topic_count === 1 ? "topic" : "topics"}
                  </p>
                </Link>
                <div className="absolute top-3.5 right-2 flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                  <Button variant="icon" onClick={() => setDraft({ id: s.id, name: s.name, description: s.description })} aria-label={`Edit ${s.name}`} title="Edit">
                    <PencilIcon className="h-4 w-4" />
                  </Button>
                  <Button variant="icon" danger onClick={() => onDelete(s.id)} aria-label={`Delete ${s.name}`} title="Delete">
                    <XIcon className="h-4 w-4" />
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
        {subjects !== null && (
          <li className="rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
            <form onSubmit={onCreate} className="space-y-2">
              <h2 className="mb-3 text-heading font-semibold">{subjects.length === 0 ? "Start with one subject" : "Add a subject"}</h2>
              <input required maxLength={200} placeholder="Operating Systems" aria-label="Subject name" value={name} onChange={(e) => setName(e.target.value)} className="field" />
              <input maxLength={2000} placeholder="What it covers (optional)" aria-label="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="field" />
              <Button type="submit" className="!mt-3 btn-sm">Add subject</Button>
            </form>
          </li>
        )}
      </ul>
      {subjects !== null && subjects.length === 0 && (
        <p className="mt-6 text-ui">
          Or{" "}
          <button type="button" onClick={() => quickAdd.open()} className="link">
            add a file
          </button>{" "}
          and name the subject as you go.
        </p>
      )}
    </div>
  );
}
