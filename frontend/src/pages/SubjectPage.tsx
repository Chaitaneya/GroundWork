import { useEffect, useState, type FormEvent } from "react";
import Button from "../components/Button";
import { ArrowLeftIcon, PencilIcon, PlusIcon, XIcon } from "../components/icons";
import { Link, useLocation, useParams } from "react-router-dom";
import { getCached, invalidate } from "../cache";
import EmptyState from "../components/EmptyState";
import { useQuickAdd } from "../components/QuickAdd";
import Skeleton from "../components/Skeleton";
import { useToast } from "../components/Toast";
import {
  ApiError,
  createTopic,
  deleteTopic,
  getSubject,
  listTopics,
  updateTopic,
  type Subject,
  type Topic,
} from "../api";
import { useTitle } from "../title";

interface Draft {
  id: number;
  name: string;
  description: string;
}

export default function SubjectPage() {
  const { subjectId } = useParams();
  const id = Number(subjectId);

  const toast = useToast();
  const quickAdd = useQuickAdd();
  // The list you came from already knew the name. Show it at once.
  const from = useLocation().state as { subject?: Subject } | null;
  const [subject, setSubject] = useState<Subject | null>(from?.subject ?? null);
  useTitle(subject?.name);
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getCached(`subject:${id}`, () => getSubject(id)),
      getCached(`topics:${id}`, () => listTopics(id)),
    ])
      .then(([s, t]) => {
        setSubject(s);
        setTopics(t);
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const topic = await createTopic(id, name.trim(), description.trim());
      setTopics((prev) => [...(prev ?? []), topic]);
      invalidate(`topics:${id}`);
      invalidate("subjects");
      invalidate("dashboard");
      setName("");
      setDescription("");
      toast.success(`Added ${topic.name}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  async function onDelete(topicId: number) {
    const removed = topics?.find((t) => t.id === topicId) ?? null;
    if (!confirm(`Delete “${removed?.name}” with its files, cards and quizzes? You can’t undo this.`)) return;
    setTopics((prev) => (prev ?? []).filter((t) => t.id !== topicId));
    try {
      await deleteTopic(topicId);
      invalidate(`topics:${id}`);
      invalidate("subjects");
      invalidate("dashboard");
      toast.success("Topic deleted");
    } catch (err) {
      setTopics((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "This topic didn’t get deleted. Try again.");
    }
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setError(null);
    try {
      const updated = await updateTopic(draft.id, {
        name: draft.name.trim(),
        description: draft.description.trim(),
      });
      setTopics((prev) => (prev ?? []).map((t) => (t.id === updated.id ? updated : t)));
      invalidate("topic"); // the list, and the page with its name on top
      invalidate("subjects");
      invalidate("dashboard");
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  if (error && !subject) {
    return (
      <div className="card p-6">
        <p role="alert" className="text-body text-bad">{error}</p>
        <Button variant="quiet" href="/subjects" className="btn-sm mt-4">
          <ArrowLeftIcon className="-ml-1 h-4 w-4" />
          All subjects
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="pt-2 pb-7">
        <Link to="/subjects" className="inline-flex items-center gap-1.5 text-ui font-medium text-quiet transition-colors hover:text-ink">
          <ArrowLeftIcon className="-ml-0.5 h-4 w-4" />
          All subjects
        </Link>
        <h1 className="mt-3 title">{subject?.name ?? <Skeleton inline className="h-[0.7em] w-64 max-w-full" />}</h1>
        {subject?.description !== "" && <p className="mt-2 max-w-[60ch] text-body">{subject?.description ?? <Skeleton inline className="h-[0.7em] w-48" />}</p>}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Topics">
          {topics === null && (
            <div className="sheet divide-y divide-line px-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="py-6">
                  <Skeleton className="h-4 w-1/2 max-w-xs" />
                </div>
              ))}
            </div>
          )}
          {topics !== null && topics.length === 0 && (
            <EmptyState
              title="No topics yet"
              message="A topic is one entry of your syllabus. Files, cards and quizzes live inside it."
              action={
                <Button onClick={() => quickAdd.open({ subjectId: id })}>
                  <PlusIcon className="-ml-1 h-4 w-4" />
                  Add material
                </Button>
              }
            />
          )}
          {topics !== null && topics.length > 0 && (
            <ul className="sheet divide-y divide-line overflow-hidden">
              {topics.map((t) => (
                <li key={t.id} className="group relative px-6 transition-colors hover:bg-well/45">
                  {draft?.id === t.id ? (
                    <form onSubmit={onSaveEdit} className="space-y-2 py-5">
                      <input required maxLength={200} value={draft.name} aria-label="Topic name" onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="field" />
                      <input maxLength={2000} placeholder="What it covers" aria-label="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className="field" />
                      <div className="flex gap-2 pt-1">
                        <Button type="submit" className="btn-sm">Save</Button>
                        <Button variant="quiet" onClick={() => setDraft(null)} className="btn-sm">Cancel</Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center gap-3 py-4">
                      <Link to={`/topics/${t.id}`} state={{ topic: t, subject: subject?.name }} className="min-w-0 flex-1 after:absolute after:inset-0">
                        <span className="block font-semibold text-ink">{t.name}</span>
                        {t.description && <span className="block truncate text-ui text-quiet">{t.description}</span>}
                      </Link>
                      <div className="relative -mr-4 flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                        <Button variant="icon" onClick={() => setDraft({ id: t.id, name: t.name, description: t.description })} aria-label={`Edit ${t.name}`} title="Edit">
                          <PencilIcon className="h-4 w-4" />
                        </Button>
                        <Button variant="icon" danger onClick={() => onDelete(t.id)} aria-label={`Delete ${t.name}`} title="Delete">
                          <XIcon className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {(topics || error) && (
          <form onSubmit={onCreate} className="rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
            <h2 className="mb-3 text-heading font-semibold">Add a topic</h2>
            <div className="space-y-2">
              <input required maxLength={200} placeholder="Process scheduling" aria-label="Topic name" value={name} onChange={(e) => setName(e.target.value)} className="field" />
              <input maxLength={2000} placeholder="What it covers (optional)" aria-label="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="field" />
            </div>
            {error && <p role="alert" className="mt-2 text-ui text-bad">{error}</p>}
            <Button type="submit" className="btn-sm mt-3">Add topic</Button>
          </form>
        )}
      </div>
    </div>
  );
}
