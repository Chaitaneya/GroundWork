import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  acceptAnswer,
  addQuestion,
  ApiError,
  deleteQuestion,
  fetchQuestionSources,
  getQuiz,
  listAttempts,
  submitAttempt,
  type Attempt,
  type AttemptResult,
  type NewQuestion,
  type Question,
  type QuizDetail,
} from "../api";
import { Reading } from "../brand";
import { invalidate } from "../cache";
import Button from "../components/Button";
import EmptyState from "../components/EmptyState";
import { ArrowLeftIcon, CheckIcon, XIcon } from "../components/icons";
import SourcesView from "../components/SourcesView";
import { useToast } from "../components/Toast";
import { shuffleAnswers } from "../tool/lib/shuffle";
import { useTitle } from "../title";

// Right answers show in two places: while you edit, and after you hand in.
type Mode = "overview" | "edit" | "take" | "result";

const EMPTY_OPTIONS = ["", "", "", ""];
const TYPES = [
  { id: "mcq", label: "Multiple choice" },
  { id: "true_false", label: "True or false" },
  { id: "short_answer", label: "Short answer" },
] as const;

function QuestionForm({ quizId, onAdded }: { quizId: number; onAdded: () => void }) {
  const [qtype, setQtype] = useState<Question["qtype"]>("mcq");
  const [prompt, setPrompt] = useState("");
  const [options, setOptions] = useState<string[]>(EMPTY_OPTIONS);
  const [correct, setCorrect] = useState(0);
  const [truth, setTruth] = useState<"True" | "False">("True");
  const [answerText, setAnswerText] = useState("");
  const [explanation, setExplanation] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const base = { qtype, prompt: prompt.trim(), options: [], answer_text: null, explanation };
    let payload: NewQuestion;
    if (qtype === "mcq") {
      if (options.filter((o) => o.trim()).length < 2) return setError("Fill in at least two options.");
      if (!options[correct]?.trim()) return setError("The option you marked as right is empty.");
      payload = { ...base, options: options.map((text, i) => ({ option_text: text.trim(), is_correct: i === correct })).filter((o) => o.option_text) };
    } else if (qtype === "true_false") {
      payload = { ...base, options: ["True", "False"].map((v) => ({ option_text: v, is_correct: v === truth })) };
    } else {
      payload = { ...base, answer_text: answerText };
    }
    try {
      await addQuestion(quizId, payload);
      onAdded();
      setPrompt("");
      setOptions(EMPTY_OPTIONS);
      setCorrect(0);
      setAnswerText("");
      setExplanation("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The question didn’t save. Try again.");
    }
  }

  const radio = "h-5 w-5 shrink-0 accent-[var(--color-ink)]";
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
      <h2 className="text-heading font-semibold">Add a question</h2>
      <div className="segments max-w-md" role="group" aria-label="Kind of question" style={{ "--n": 3, "--i": TYPES.findIndex((t) => t.id === qtype) } as CSSProperties}>
        {TYPES.map((t) => (
          <button key={t.id} type="button" aria-pressed={qtype === t.id} onClick={() => setQtype(t.id)} className="segment">
            {t.label}
          </button>
        ))}
      </div>
      <textarea required rows={2} placeholder="Question" aria-label="Question" value={prompt} onChange={(e) => setPrompt(e.target.value)} className="field" />
      {qtype === "mcq" && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-note text-quiet">Mark the right one.</legend>
          {options.map((opt, i) => (
            <div key={i} className="flex items-center gap-3">
              <input type="radio" name="correct" checked={correct === i} onChange={() => setCorrect(i)} aria-label={`Option ${i + 1} is right`} className={radio} />
              <input
                placeholder={`Option ${i + 1}${i < 2 ? "" : ", if you need it"}`}
                aria-label={`Option ${i + 1}`}
                value={opt}
                onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
                className="field"
              />
            </div>
          ))}
        </fieldset>
      )}
      {qtype === "true_false" && (
        <fieldset className="flex items-center gap-5 text-ui font-medium text-ink">
          <legend className="sr-only">Right answer</legend>
          {(["True", "False"] as const).map((v) => (
            <label key={v} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="truth" checked={truth === v} onChange={() => setTruth(v)} className={radio} /> {v}
            </label>
          ))}
        </fieldset>
      )}
      {qtype === "short_answer" && (
        <input required placeholder="Right answer. Capitals and commas don’t count." aria-label="Right answer" value={answerText} onChange={(e) => setAnswerText(e.target.value)} className="field" />
      )}
      <input placeholder="Why it’s right (optional)" aria-label="Explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} className="field" />
      {error && <p role="alert" className="text-ui text-bad">{error}</p>}
      <Button type="submit" className="btn-sm">Add question</Button>
    </form>
  );
}

/** One question at a time. You can go back and change an answer. */
function Take({ quiz, onDone, onQuit }: { quiz: QuizDetail; onDone: (answers: Record<number, string>, result: AttemptResult) => void; onQuit: () => void }) {
  const toast = useToast();
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  // A new order for each try. The AI nearly always writes the right answer first.
  const [options] = useState(() => new Map(quiz.questions.map((x) => [x.id, x.qtype === "mcq" ? shuffleAnswers(x.options, (o) => o.option_text) : x.options])));
  const q = quiz.questions[at];
  const isLast = at === quiz.questions.length - 1;
  const blank = quiz.questions.filter((x) => !answers[x.id]?.trim()).length;
  const answer = (value: string) => setAnswers({ ...answers, [q.id]: value });

  async function handIn() {
    if (blank > 0 && !confirm(`${blank} ${blank === 1 ? "question has" : "questions have"} no answer yet. Hand in anyway?`)) return;
    setBusy(true);
    try {
      onDone(answers, await submitAttempt(quiz.id, quiz.questions.map((x) => ({ question_id: x.id, given_answer: answers[x.id] ?? "" }))));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Your answers didn’t go through. They’re still here, so try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl pt-2 sm:pt-6">
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full origin-left rounded-full bg-brand transition-transform duration-500 ease-spring" style={{ transform: `scaleX(${(quiz.questions.length - blank) / quiz.questions.length})` }} />
        </div>
        <p className="text-note font-medium text-quiet">
          {at + 1} of {quiz.questions.length}
        </p>
        <button type="button" onClick={onQuit} className="btn-icon -mr-3.5" aria-label="Leave the quiz" title="Leave the quiz">
          <XIcon className="h-5 w-5" />
        </button>
      </div>
      <form
        className="sheet mt-3 flex min-h-[26rem] flex-col p-6 sm:p-9"
        onSubmit={(e) => {
          e.preventDefault();
          if (isLast) void handIn();
          else setAt(at + 1);
        }}
      >
        <div key={q.id} className="rise">
          <h1 className="text-[1.375rem] leading-[1.3] font-semibold tracking-[-0.018em]">{q.prompt}</h1>
          {q.qtype === "short_answer" ? (
            <input autoFocus placeholder="Your answer" aria-label="Your answer" value={answers[q.id] ?? ""} onChange={(e) => answer(e.target.value)} className="field mt-6" />
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-2" role="radiogroup" aria-label="Answers">
              {options.get(q.id)?.map((o) => {
                const picked = answers[q.id] === String(o.id);
                return (
                  <button key={o.id} type="button" role="radio" aria-checked={picked} onClick={() => answer(String(o.id))} className="option" data-state={picked ? "picked" : ""}>
                    {o.option_text}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-8">
          <Button variant="quiet" onClick={() => setAt(at - 1)} disabled={at === 0}>Back</Button>
          <Button type="submit" variant={isLast || answers[q.id]?.trim() ? "primary" : "quiet"} disabled={busy}>{isLast ? (busy ? "Handing in" : "Hand in") : answers[q.id]?.trim() ? "Next" : "Skip"}</Button>
        </div>
      </form>
    </div>
  );
}

export default function QuizPage() {
  const id = Number(useParams().quizId);
  const toast = useToast();
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  useTitle(quiz?.title);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [mode, setMode] = useState<Mode>("overview");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    getQuiz(id).then(setQuiz).catch((e: Error) => setError(e.message));
    listAttempts(id).then(setAttempts).catch(() => {});
  }, [id]);
  useEffect(reload, [reload]);

  /** A new score, here and on the home page. */
  function scored() {
    listAttempts(id).then(setAttempts).catch(() => {});
    invalidate("dashboard");
  }

  async function accept(question: number) {
    if (!result) return;
    try {
      await acceptAnswer(result.id, question);
      setResult({ ...result, results: result.results.map((r) => (r.question_id === question ? { ...r, is_correct: true, can_accept: false } : r)) });
      scored();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "That didn’t go through. Try again.");
    }
  }

  if (error && !quiz) {
    return (
      <div className="card p-6">
        <p role="alert" className="text-body text-bad">{error}</p>
        <Button variant="quiet" href="/subjects" className="btn-sm mt-4">All subjects</Button>
      </div>
    );
  }
  if (!quiz) {
    return (
      <div key="loading" className="flex min-h-[60dvh] items-center justify-center" role="status" aria-label="Loading">
        <Reading />
      </div>
    );
  }

  if (mode === "take") {
    return (
      <Take
        quiz={quiz}
        onQuit={() => setMode("overview")}
        onDone={(given, res) => {
          setAnswers(given);
          setResult(res);
          setMode("result");
          window.scrollTo({ top: 0 });
          scored();
        }}
      />
    );
  }

  const count = quiz.questions.length;
  const right = result?.results.filter((r) => r.is_correct).length ?? 0;
  const given = (q: Question) => (q.qtype === "short_answer" ? answers[q.id]?.trim() : q.options.find((o) => String(o.id) === answers[q.id])?.option_text) || "Nothing";
  const back = (
    <Link to={`/topics/${quiz.topic_id}?tab=quizzes`} className="inline-flex items-center gap-1.5 text-ui font-medium text-quiet transition-colors hover:text-ink">
      <ArrowLeftIcon className="-ml-0.5 h-4 w-4" />
      All quizzes
    </Link>
  );

  if (mode === "result" && result) {
    return (
      <div className="mx-auto max-w-2xl">
        <section className="sheet p-7 sm:p-10">
          <p className="text-body font-medium text-quiet">{quiz.title}</p>
          <h1 className="mt-1 headline">
            {right} of {count} right.
          </h1>
          <div className="mt-8 flex flex-wrap gap-2">
            <Button onClick={() => setMode("take")}>Take it again</Button>
            <Button variant="quiet" onClick={() => setMode("overview")}>Done</Button>
          </div>
        </section>
        <ol className="mt-3 space-y-3">
          {quiz.questions.map((q) => {
            const r = result.results.find((x) => x.question_id === q.id);
            if (!r) return null;
            return (
              <li key={q.id} className="card flex gap-4 p-6">
                <span className={`option-badge mt-0.5 ${r.is_correct ? "bg-good" : "bg-bad"}`} aria-label={r.is_correct ? "Right" : "Wrong"} role="img">
                  {r.is_correct ? <CheckIcon className="h-3.5 w-3.5 [stroke-width:3]" /> : <XIcon className="h-3 w-3 [stroke-width:3]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{q.prompt}</p>
                  <p className="mt-2 text-body">{r.correct_answer}</p>
                  {(!r.is_correct || q.qtype === "short_answer") && <p className="text-ui text-quiet">You answered: {given(q)}</p>}
                  {r.explanation && <p className="mt-2 text-ui">{r.explanation}</p>}
                  {r.can_accept && (
                    <Button variant="quiet" onClick={() => void accept(q.id)} className="btn-sm mt-3">
                      Count mine as right
                    </Button>
                  )}
                  {q.origin === "ai" && (
                    <div className="mt-3">
                      <SourcesView fetch={() => fetchQuestionSources(q.id)} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (mode === "edit") {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="flex flex-wrap items-end justify-between gap-3 pt-2 pb-6">
          <div>
            <h1 className="title">{quiz.title}</h1>
            <p className="mt-1 text-ui text-quiet">The right answers show while you edit.</p>
          </div>
          <Button onClick={() => setMode("overview")}>Done</Button>
        </div>
        <ol className="space-y-3">
          {quiz.questions.map((q) => (
            <li key={q.id} className="card relative p-6">
              <p className="pr-10 font-semibold text-ink">{q.prompt}</p>
              {q.qtype === "short_answer" ? (
                <p className="mt-2 text-body">{q.answer_text}</p>
              ) : (
                <ul className="mt-3 space-y-1.5 text-body">
                  {q.options.map((o) => (
                    <li key={o.id} className={`flex items-center gap-2.5 ${o.is_correct ? "font-medium text-ink" : ""}`}>
                      <span className="flex w-4 justify-center text-good">{o.is_correct && <CheckIcon className="h-4 w-4 [stroke-width:2.5]" />}</span>
                      {o.option_text}
                    </li>
                  ))}
                </ul>
              )}
              {q.explanation && <p className="mt-3 text-ui text-quiet">{q.explanation}</p>}
              {q.origin === "ai" && (
                <div className="mt-3">
                  <SourcesView fetch={() => fetchQuestionSources(q.id)} />
                </div>
              )}
              <Button
                variant="icon"
                danger
                className="!absolute top-3.5 right-2"
                aria-label="Delete this question"
                title="Delete"
                onClick={async () => {
                  if (!confirm("Delete this question?")) return;
                  await deleteQuestion(q.id).catch((e: Error) => setError(e.message));
                  reload();
                }}
              >
                <XIcon className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ol>
        {error && <p role="alert" className="mt-3 text-ui text-bad">{error}</p>}
        <div className="mt-8">
          <QuestionForm quizId={id} onAdded={reload} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="pt-2 pb-4">{back}</div>
      {count === 0 ? (
        <EmptyState title={quiz.title} message="This quiz has no questions yet." action={<Button onClick={() => setMode("edit")}>Add questions</Button>} />
      ) : (
        <section className="sheet flex min-h-[20rem] flex-col p-7 sm:p-10">
          <p className="text-body font-medium text-quiet">
            {count} {count === 1 ? "question" : "questions"}
          </p>
          <h1 className={`mt-1 ${quiz.title.length > 40 ? "title" : "headline"}`}>{quiz.title}</h1>
          <div className="mt-auto flex flex-wrap gap-2 pt-10">
            <Button onClick={() => setMode("take")} className="btn-lg">Take the quiz</Button>
            <Button variant="quiet" onClick={() => setMode("edit")} className="btn-lg">Edit</Button>
          </div>
        </section>
      )}
      {attempts.length > 0 && (
        <section className="sheet mt-3 p-7">
          <h2 className="text-heading font-semibold">Your scores</h2>
          <ul className="mt-3 divide-y divide-line">
            {attempts.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-3 text-ui">
                <span>{new Date(a.started_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</span>
                <span className="text-body font-bold text-ink">{a.score_pct === null ? "Not finished" : `${Math.round(a.score_pct)}%`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
