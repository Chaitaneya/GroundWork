import { useEffect, useState, type FormEvent } from "react";
import Button from "../components/Button";
import { ArrowLeftIcon, PencilIcon, PlusIcon, XIcon } from "../components/icons";
import { Link, useParams } from "react-router-dom";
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
  const [subject, setSubject] = useState<Subject | null>(null);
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
      toast.success(`Added "${topic.name}"`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  async function onDelete(topicId: number) {
    if (!confirm("Delete this topic?")) return;
    const removed = topics?.find((t) => t.id === topicId) ?? null;
    setTopics((prev) => (prev ?? []).filter((t) => t.id !== topicId));
    try {
      await deleteTopic(topicId);
      invalidate(`topics:${id}`);
      invalidate("subjects");
      invalidate("dashboard");
      toast.success("Topic deleted");
    } catch (err) {
      setTopics((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "Could not delete this topic");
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
      invalidate(`topics:${id}`);
      invalidate("subjects");
      invalidate("dashboard");
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  if (error && !subject) {
    return (
      <div className="space-y-3">
        <p className="text-[#B4231F]">{error}</p>
        <Button
          variant="quiet"
          href="/subjects"
          className="flex items-center gap-1.5 !py-1.5 !text-[13px]"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to subjects
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <Button
          variant="quiet"
          href="/subjects"
          className="flex items-center gap-1.5 !py-1.5 !text-[13px]"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          All subjects
        </Button>
        <h2 className="mt-2 text-2xl font-bold text-ink">{subject?.name ?? "…"}</h2>
        {subject?.description && <p className="mt-1 text-dust">{subject.description}</p>}
      </div>

      <section>
        <h3 className="mb-4 text-lg font-semibold text-ink">Topics</h3>
        {topics === null && (
          <ul className="space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="card px-4 py-3">
                <Skeleton className="h-4 w-1/2 max-w-xs" />
              </li>
            ))}
          </ul>
        )}
        {topics !== null && topics.length === 0 && (
          <EmptyState
            message="No topics yet — this is where your syllabus entries go."
            action={
              <Button onClick={() => quickAdd.open({ subjectId: id })} className="flex items-center gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Add material
              </Button>
            }
          />
        )}
        <ul className="space-y-2">
          {(topics ?? []).map((t) => (
            <li key={t.id} className="card card-interactive px-4 py-3">
              {draft?.id === t.id ? (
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
                <div className="flex items-center justify-between">
                  <Link to={`/topics/${t.id}`} className="min-w-0 flex-1">
                    <p className="font-medium text-ink hover:text-bluedark">{t.name}</p>
                    {t.description && (
                      <p className="truncate text-sm text-dust">{t.description}</p>
                    )}
                  </Link>
                  <div className="ml-3 flex gap-1">
                    <Button
                      variant="icon"
                      onClick={() => setDraft({ id: t.id, name: t.name, description: t.description })}
                      title="Edit topic"
                    >
                      <PencilIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="icon" danger onClick={() => onDelete(t.id)} title="Delete topic">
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
        <h3 className="mb-4 text-lg font-semibold text-ink">Add a topic</h3>
        <form onSubmit={onCreate} className="card space-y-3 p-5">
          <input
            required
            maxLength={200}
            placeholder="Topic name, e.g. Process Scheduling"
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
          {error && <p className="text-sm text-[#B4231F]">{error}</p>}
          <Button type="submit">Add topic</Button>
        </form>
      </section>
    </div>
  );
}
