import { useRef, useState, type ReactNode } from "react";
import { CheckIcon, XIcon } from "../components/icons";
import { SourceChip } from "./AnswerText";
import { BESIDE } from "./lib/layout";
import type { Source } from "./lib/citations";
import type { QuizQuestion } from "./lib/study";

interface Props {
  questions: QuizQuestion[];
  title: ReactNode;
  onJump: (s: Source) => void;
  /** How many there will be, while the AI is still writing. */
  expected?: number;
  /** You moved on to the next question. */
  onNext?: () => void;
}

/** One question at a time. After each answer you see the line that settles it. */
export default function Quiz({ questions, title, onJump, expected, onNext }: Props) {
  const [set, setSet] = useState<number[] | null>(null); // null means all of them
  const [at, setAt] = useState(0);
  const [picks, setPicks] = useState<Record<number, number>>({});

  const box = useRef<HTMLDivElement>(null);
  function next() {
    setAt(at + 1);
    onNext?.();
    requestAnimationFrame(() => box.current?.scrollIntoView({ block: "start" }));
  }

  const order = set ?? questions.map((_, i) => i);
  const id = order[at];
  const missed = order.filter((i) => i in picks && picks[i] !== questions[i].correct);
  const right = order.filter((i) => picks[i] === questions[i].correct).length;
  const total = Math.max(expected ?? 0, order.length);

  function start(only: number[] | null) {
    setSet(only);
    setAt(0);
    setPicks({});
  }

  function pick(option: number) {
    if (id in picks) return;
    setPicks({ ...picks, [id]: option });
    // Beside the document there's room to show the line right away.
    if (matchMedia(BESIDE).matches) onJump(questions[id].source);
  }

  const bar = (
    <div className="mt-3 flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-well">
        <div className="h-full origin-left rounded-full bg-brand transition-transform duration-500 ease-spring" style={{ transform: `scaleX(${order.filter((i) => i in picks).length / total})` }} />
      </div>
      <span className="text-note font-medium text-quiet">
        {Math.min(at + 1, total)} of {total}
      </span>
    </div>
  );

  if (id === undefined) {
    if (expected) {
      return (
        <div>
          <h2 className="text-heading font-semibold">{title}</h2>
          {bar}
          <p className="mt-6 text-ui text-quiet">You’re quicker than the AI. The next question is on its way.</p>
        </div>
      );
    }
    return (
      <div>
        <h2 className="text-heading font-semibold">{title}</h2>
        <div className="rise mt-4 rounded-box bg-well p-6">
          <p className="title">
            {right} of {order.length}
          </p>
          <p className="mt-1 text-body">{missed.length === 0 ? "All right. Try the next chapter." : "Read these lines again, then retake them:"}</p>
          {missed.length > 0 && (
            <ul className="mt-4 space-y-2.5 text-ui text-ink">
              {missed.map((i) => (
                <li key={i}>
                  {questions[i].question} <SourceChip source={questions[i].source} onJump={onJump} />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            {missed.length > 0 && (
              <button type="button" onClick={() => start(missed)} className="btn btn-primary">
                Retake {missed.length === 1 ? "that one" : `those ${missed.length}`}
              </button>
            )}
            <button type="button" onClick={() => start(null)} className="btn btn-quiet">
              Start over
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[id];
  const picked = picks[id];
  const done = picked !== undefined;
  return (
    <div
      ref={box}
      onKeyDown={(e) => {
        const n = Number(e.key);
        if (n >= 1 && n <= q.options.length) pick(n - 1);
      }}
    >
      <h2 className="text-heading font-semibold">{title}</h2>
      {bar}
      <div key={id} className="rise mt-6">
        <p className="text-[1.1875rem] leading-snug font-semibold tracking-[-0.016em] text-balance text-ink">{q.question}</p>
        <div className="mt-4 grid grid-cols-1 gap-2">
          {q.options.map((option, i) => {
            const isRight = i === q.correct;
            const state = !done ? "" : isRight ? "right" : i === picked ? "wrong" : "rest";
            return (
              <button key={i} type="button" onClick={() => pick(i)} aria-disabled={done} className="option" data-state={state}>
                <span className="min-w-0 flex-1">{option}</span>
                {state === "right" && (
                  <span className="option-badge bg-good" aria-label="Right answer">
                    <CheckIcon className="h-3.5 w-3.5 [stroke-width:3]" />
                  </span>
                )}
                {state === "wrong" && (
                  <span className="option-badge bg-bad" aria-label="Your answer">
                    <XIcon className="h-3 w-3 [stroke-width:3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {done && (
          <div className="rise mt-5 flex items-center justify-between gap-3" role="status" data-keep>
            <p className="text-ui">
              <strong className="font-semibold text-ink">{picked === q.correct ? "Right." : "Not this time."}</strong> Here’s the line: <SourceChip source={q.source} onJump={onJump} />
            </p>
            <button type="button" autoFocus onClick={next} className="btn btn-primary">
              {at + 1 < order.length || expected ? "Next" : "Finish"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
