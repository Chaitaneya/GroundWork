import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, createQuiz, deleteQuiz, listQuizzes, type Quiz } from "../api";
import { invalidate } from "../cache";
import Button from "./Button";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import Skeleton from "./Skeleton";
import { useToast } from "./Toast";
import { XIcon } from "./icons";

export default function QuizzesSection({ topicId }: { topicId: number }) {
  const toast = useToast();
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => listQuizzes(topicId).then(setQuizzes).catch((e: Error) => setError(e.message)),
    [topicId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const quiz = await createQuiz(topicId, title.trim());
      setQuizzes((prev) => [...(prev ?? []), quiz]);
      invalidate("dashboard");
      setTitle("");
      toast.success(`Created ${quiz.title}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  async function onDelete(id: number) {
    const removed = quizzes?.find((q) => q.id === id) ?? null;
    if (!confirm(`Delete “${removed?.title}” with its questions and scores? You can’t undo this.`)) return;
    setQuizzes((prev) => (prev ?? []).filter((q) => q.id !== id));
    try {
      await deleteQuiz(id);
      invalidate("dashboard");
      toast.success("Quiz deleted");
    } catch (err) {
      setQuizzes((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "This quiz didn’t get deleted. Try again.");
    }
  }

  return (
    <div className="space-y-3">
      <GenerateBar topicId={topicId} kind="quiz" onDone={() => { void load(); invalidate("dashboard"); }} />
      {quizzes === null && (
        <div className="card p-6">
          <Skeleton className="h-4 w-1/2 max-w-sm" />
        </div>
      )}
      {quizzes?.length === 0 && <EmptyState title="No quizzes yet" message="Make one from your files, or start an empty one below and add your own questions." />}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(quizzes ?? []).map((q) => (
          <li key={q.id} className="card card-interactive group relative p-6">
            <Link to={`/quizzes/${q.id}`} className="block after:absolute after:inset-0 after:rounded-box">
              <h2 className="pr-10 text-heading font-semibold">{q.title}</h2>
              <p className="mt-1 text-ui text-quiet">
                {q.question_count} {q.question_count === 1 ? "question" : "questions"}
              </p>
            </Link>
            <Button variant="icon" danger onClick={() => onDelete(q.id)} aria-label={`Delete ${q.title}`} title="Delete" className="!absolute top-3.5 right-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
              <XIcon className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>

      {(quizzes || error) && (
        <form onSubmit={onCreate} className="!mt-8 max-w-xl rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
          <h2 className="mb-3 text-heading font-semibold">Start an empty quiz</h2>
          <div className="flex gap-2">
            <input required maxLength={255} placeholder="Normalization basics" aria-label="Quiz title" value={title} onChange={(e) => setTitle(e.target.value)} className="field flex-1" />
            <Button type="submit">Create</Button>
          </div>
          {error && <p role="alert" className="mt-2 text-ui text-bad">{error}</p>}
        </form>
      )}
    </div>
  );
}
