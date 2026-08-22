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
      toast.success(`Created "${quiz.title}"`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this quiz, its questions, and all attempts?")) return;
    const removed = quizzes?.find((q) => q.id === id) ?? null;
    setQuizzes((prev) => (prev ?? []).filter((q) => q.id !== id));
    try {
      await deleteQuiz(id);
      invalidate("dashboard");
      toast.success("Quiz deleted");
    } catch (err) {
      setQuizzes((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "Could not delete this quiz");
    }
  }

  return (
    <div className="space-y-6">
      <GenerateBar topicId={topicId} kind="quiz" onDone={() => { load(); invalidate("dashboard"); }} />
      {quizzes === null && (
        <ul className="space-y-2">
          {[0, 1, 2].map((i) => (
            <li key={i} className="card space-y-1.5 px-4 py-3">
              <Skeleton className="h-4 w-1/2 max-w-sm" />
              <Skeleton className="h-3.5 w-24" />
            </li>
          ))}
        </ul>
      )}
      {quizzes !== null && quizzes.length === 0 && (
        <EmptyState message="No quizzes yet — create one below, then add questions to it." />
      )}
      <ul className="space-y-2">
        {(quizzes ?? []).map((q) => (
          <li
            key={q.id}
            className="card card-interactive flex items-center justify-between px-4 py-3"
          >
            <Link to={`/quizzes/${q.id}`} className="min-w-0 flex-1">
              <p className="font-medium text-ink hover:text-bluedark">{q.title}</p>
              <p className="text-xs text-dust/80">
                {q.question_count} {q.question_count === 1 ? "question" : "questions"}
              </p>
            </Link>
            <div className="ml-3 flex items-center gap-1">
              <Button variant="icon" danger onClick={() => onDelete(q.id)} title="Delete quiz">
                <XIcon className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={onCreate} className="card flex max-w-xl gap-3 p-5">
        <input
          required
          maxLength={255}
          placeholder="Quiz title, e.g. Normalization basics"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="flex-1 rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
        />
        <Button type="submit">Create</Button>
        {error && <p className="text-sm text-[#B4231F]">{error}</p>}
      </form>
    </div>
  );
}
