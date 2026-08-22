import { useEffect, useState, type FormEvent } from "react";
import Button from "../components/Button";
import { PencilIcon, PlusIcon, XIcon } from "../components/icons";
import { Link } from "react-router-dom";
import { getCached, invalidate } from "../cache";
import EmptyState from "../components/EmptyState";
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

interface Draft {
  id: number;
  name: string;
  description: string;
}

export default function SubjectsPage() {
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
      toast.success(`Added "${subject.name}"`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this subject and all its topics?")) return;
    const removed = subjects?.find((s) => s.id === id) ?? null;
    setSubjects((prev) => (prev ?? []).filter((s) => s.id !== id));
    try {
      await deleteSubject(id);
      invalidate("subjects");
      toast.success("Subject deleted");
    } catch (err) {
      setSubjects((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "Could not delete this subject");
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
      invalidate("subjects");
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 text-xl font-semibold text-ink">Your subjects</h2>
        {subjects === null && !error && (
          <ul className="grid gap-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="card space-y-2 p-5">
                <Skeleton className="h-4 w-2/3 max-w-40" />
                <Skeleton className="h-3.5 w-1/3 max-w-24" />
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mb-3 text-sm text-[#B4231F]">{error}</p>}
        {subjects !== null && subjects.length === 0 && (
          <EmptyState
            message="No subjects yet — create your first one below, or drop in a file and we'll set one up for you."
            action={
              <Button onClick={() => quickAdd.open()} className="flex items-center gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Add material
              </Button>
            }
          />
        )}
        <ul className="grid gap-4 sm:grid-cols-2">
          {(subjects ?? []).map((s) => (
            <li key={s.id} className="card card-interactive group p-5">
              {draft?.id === s.id ? (
                <form onSubmit={onSaveEdit} className="space-y-2">
                  <input
                    required
                    maxLength={200}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full rounded-lg border border-edge px-3 py-1.5 focus:border-blue/60 focus:outline-none"
                  />
                  <input
                    maxLength={2000}
                    placeholder="Description (optional)"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full rounded-lg border border-edge px-3 py-1.5 focus:border-blue/60 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <Button type="submit" className="!px-3 !py-1.5 !text-[13px]">
                      Save
                    </Button>
                    <button
                      type="button"
                      onClick={() => setDraft(null)}
                      className="rounded-lg px-3 py-1.5 text-sm text-dust hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/subjects/${s.id}`} className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold text-ink group-hover:text-bluedark">
                      {s.name}
                    </h3>
                    {s.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-dust">{s.description}</p>
                    )}
                    <p className="mt-2 text-xs font-medium text-dust/80">
                      {s.topic_count} {s.topic_count === 1 ? "topic" : "topics"}
                    </p>
                  </Link>
                  <div className="flex gap-1">
                    <Button
                      variant="icon"
                      onClick={() => setDraft({ id: s.id, name: s.name, description: s.description })}
                      title="Edit subject"
                    >
                      <PencilIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="icon" danger onClick={() => onDelete(s.id)} title="Delete subject">
                      <XIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-md">
        <h2 className="mb-4 text-xl font-semibold text-ink">Add a subject</h2>
        <form onSubmit={onCreate} className="card space-y-3 p-5">
          <input
            required
            maxLength={200}
            placeholder="Subject name, e.g. Operating Systems"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
          />
          <input
            maxLength={2000}
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
          />
          <Button type="submit">Add subject</Button>
        </form>
      </section>
    </div>
  );
}
