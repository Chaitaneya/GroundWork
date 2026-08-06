import { useEffect, useState, type FormEvent } from "react";
import Button from "../components/Button";
import { PencilIcon, PlusIcon, XIcon } from "../components/icons";
import { Link, useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import { useQuickAdd } from "../components/QuickAdd";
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
    Promise.all([getSubject(id), listTopics(id)])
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
      setName("");
      setDescription("");
      toast.success(`Added "${topic.name}"`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  async function onDelete(topicId: number) {
    if (!confirm("Delete this topic?")) return;
    try {
      await deleteTopic(topicId);
      setTopics((prev) => (prev ?? []).filter((t) => t.id !== topicId));
      toast.success("Topic deleted");
    } catch (err) {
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
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  if (error && !subject) {
    return (
      <div>
        <p className="text-[#B4231F]">{error}</p>
        <Link to="/subjects" className="text-blue hover:underline">← Back to subjects</Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <Link to="/subjects" className="text-sm text-blue hover:underline">← All subjects</Link>
        <h2 className="mt-2 text-2xl font-bold text-ink">{subject?.name ?? "…"}</h2>
        {subject?.description && <p className="mt-1 text-dust">{subject.description}</p>}
      </div>

      <section>
        <h3 className="mb-4 text-lg font-semibold text-ink">Topics</h3>
        {topics === null && <p className="text-dust">Loading…</p>}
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
            <li
              key={t.id}
              className="rounded-lg border border-edge bg-lamp px-4 py-3 shadow-sm"
            >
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
                    <button
                      type="submit"
                      className="rounded-lg bg-blue px-3 py-1.5 text-sm font-medium text-white hover:bg-bluedark"
                    >
                      Save
                    </button>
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
                  <div className="ml-3 flex gap-2">
                    <button
                      onClick={() =>
                        setDraft({ id: t.id, name: t.name, description: t.description })
                      }
                      className="text-sm text-dust/80 hover:text-bluedark"
                      title="Edit topic"
                    ><PencilIcon /></button>
                    <button
                      onClick={() => onDelete(t.id)}
                      className="text-sm text-dust/80 hover:text-[#B4231F]"
                      title="Delete topic"
                    ><XIcon /></button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-md">
        <h3 className="mb-4 text-lg font-semibold text-ink">Add a topic</h3>
        <form onSubmit={onCreate} className="space-y-3 rounded-xl border border-edge bg-lamp p-5 shadow-sm">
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
          <button
            type="submit"
            className="rounded-lg bg-blue px-4 py-2 font-medium text-white hover:bg-bluedark"
          >
            Add topic
          </button>
        </form>
      </section>
    </div>
  );
}
