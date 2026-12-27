import { useEffect, useMemo, useRef, useState } from "react";
import { Reading } from "../brand";
import AnswerText from "./AnswerText";
import { Copy } from "./AskPane";
import Deck from "./Deck";
import ExportMenu from "./ExportMenu";
import Quiz from "./Quiz";
import Waiting from "./Waiting";
import { ask, type Wait } from "./lib/ask";
import { backUp, parseAnswer, type QuoteChecker, type Source } from "./lib/citations";
import { count as countOne } from "./lib/count";
import { askFree, FreeUnavailable, spendFree, USED_UP } from "./lib/free";
import { FREE_BUDGET, FREE_LIMITS } from "./lib/limits";
import type { StudyKind } from "./lib/prompt";
import { AiError, providerById, type Connection } from "./lib/providers";
import type { Page, PdfIndex } from "./lib/search";
import { makeCards, makeQuiz, makeSummary, requestsFor, splitIntoParts, type Card, type JobOptions, type Progress, type QuizQuestion } from "./lib/study";

const WORDS: Record<StudyKind, { title: string; make: string; again: string }> = {
  summary: { title: "Summarize it", make: "Summarize", again: "Summarize again" },
  cards: { title: "Make flashcards", make: "Make flashcards", again: "Make new cards" },
  quiz: { title: "Make a quiz", make: "Make a quiz", again: "Make a new quiz" },
};

/** The last page that has something to read. */
const lastWithText = (pages: Page[]) => pages.findLast((p) => p.text.trim())?.page ?? 0;

interface Props {
  kind: StudyKind;
  index: PdfIndex;
  /** Pages with next to no text. */
  silent: number[];
  checker: QuoteChecker;
  pdfName: string;
  connection: Connection | null;
  freeLeft: number;
  current: Source | null;
  onStart: () => void;
  /** The next card or question came up. */
  onNext: () => void;
  onFreeUsed: () => void;
  onNeedKey: (reason?: string) => void;
  onKeyEnded: (reason: string) => void;
  onJump: (s: Source) => void;
  onEvidence: (s: Source[]) => void;
}

export default function StudyPane({ kind, index, silent, checker, pdfName, connection, freeLeft, current, onStart, onNext, onFreeUsed, onNeedKey, onKeyEnded, onJump, onEvidence }: Props) {
  const last = index.pages.length;
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState(String(last));
  const [count, setCount] = useState(10);
  const [wait, setWait] = useState<Wait | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [run, setRun] = useState(0);
  const [summary, setSummary] = useState("");
  const [cutAt, setCutAt] = useState(0); // the page a free summary stopped at, or 0
  const [cards, setCards] = useState<Card[]>([]);
  const [quiz, setQuiz] = useState<QuizQuestion[]>([]);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const first = Number(from);
  const end = Number(to);
  const validRange = Number.isInteger(first) && Number.isInteger(end) && first >= 1 && end <= last && first <= end;
  const pages = useMemo(() => (validRange ? index.pages.slice(first - 1, end) : []), [index, first, end, validRange]);
  // Pictures only. If that goes for the whole PDF, we may have misjudged it.
  const nothingToRead = validRange && silent.length < last && pages.every((p) => silent.includes(p.page));
  const provider = connection && providerById(connection.provider);
  const requests = useMemo(() => (provider ? requestsFor(kind, pages, provider.budget, count) : 0), [provider, kind, pages, count]);
  // Without a key, one request has to do. A summary then stops where the text gets too long for it.
  const upTo = useMemo(() => (!provider && kind === "summary" ? splitIntoParts(pages, FREE_BUDGET.summary)[0]?.at(-1)?.page : undefined), [provider, kind, pages]);
  const cutShort = upTo !== undefined && upTo < lastWithText(pages);
  const tooMany = !provider && kind !== "summary" && count > FREE_LIMITS.items;
  const hasResult = Boolean(summary || cards.length || quiz.length);
  const expected = progress ? count : undefined;

  async function make() {
    if (!connection && freeLeft <= 0) {
      countOne("limit");
      return onNeedKey(USED_UP);
    }
    if (tooMany) return onNeedKey(`More than ${FREE_LIMITS.items} at once needs a sign-in. It’s free.`);
    setError("");
    setSummary("");
    setCards([]);
    setQuiz([]);
    setRun((n) => n + 1);
    setCutAt(cutShort ? upTo : 0);
    setProgress({ part: 1, parts: Math.max(requests, 1) });
    onStart();
    const abort = (stop.current = new AbortController());
    const job: JobOptions = {
      pages,
      checker,
      budget: provider?.budget ?? FREE_BUDGET[kind],
      single: !connection,
      onProgress: setProgress,
      ask: ({ messages, maxTokens, passages }, onText = () => {}) =>
        connection
          ? ask(connection, messages, {
              // Models that think before they write need room for both.
              maxTokens: provider?.room ?? maxTokens + 4000,
              signal: abort.signal,
              onText,
              onWait: setWait,
            })
          : askFree({ kind, passages }, onText, abort.signal),
    };
    try {
      if (kind === "summary") {
        const text = backUp(await makeSummary(job, setSummary), checker, pages).answer;
        setSummary(text);
        onEvidence(parseAnswer(text, checker).flatMap((s) => (s.type === "source" && s.source.found ? [s.source] : [])));
      }
      if (kind === "cards") onEvidence((await makeCards(count, job, setCards)).map((c) => c.source));
      if (kind === "quiz") await makeQuiz(count, job, setQuiz);
      if (!connection) spendFree();
      countOne(kind);
    } catch (err) {
      if ((err as Error).name === "AbortError") return; // you pressed Stop
      const needsKey = err instanceof FreeUnavailable || (err instanceof AiError && err.kind === "key");
      countOne(needsKey ? "limit" : "failed");
      if (err instanceof FreeUnavailable) onNeedKey(err.message);
      else if (needsKey) onKeyEnded((err as Error).message);
      else setError((err as Error).message);
    } finally {
      setProgress(null);
      onFreeUsed();
    }
  }

  const waiting = progress && (
    <div className="flex items-center gap-3 text-ui text-quiet" aria-live="polite">
      <Reading />
      <span>
        {wait ? <Waiting key={wait.until} wait={wait} name={provider?.name ?? ""} /> : progress.parts > 1 ? `Reading part ${progress.part} of ${progress.parts}` : "Reading the pages"}
      </span>
      <button type="button" onClick={() => stop.current?.abort()} className="btn btn-sm btn-quiet ml-auto">
        Stop
      </button>
    </div>
  );

  const pageBox = "field !w-16 !px-2 text-center tabular-nums";
  const controls = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void make();
      }}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-ui font-medium text-ink">
        <div className="flex items-center gap-2">
          <label htmlFor={`${kind}-from`}>Pages</label>
          <input id={`${kind}-from`} inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} className={pageBox} aria-label="First page" />
          <span className="font-normal text-quiet">to</span>
          <input inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} className={pageBox} aria-label="Last page" />
        </div>
        {kind !== "summary" && (
          <label className="flex items-center gap-2">
            {kind === "cards" ? "Cards" : "Questions"}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="field !w-[4.5rem]">
              {(kind === "cards" ? [10, 20, 40] : [5, 10, 20]).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <button type="submit" disabled={!validRange || nothingToRead} className={`btn mt-4 w-full ${hasResult ? "btn-quiet" : "btn-primary"}`}>
        {hasResult ? WORDS[kind].again : WORDS[kind].make}
      </button>
      <p className="mt-2.5 text-note text-quiet" aria-live="polite">
        {!validRange
          ? `Pick pages between 1 and ${last}.`
          : nothingToRead
            ? "These pages have no text to read. They may be scans."
            : provider && requests > 1
              ? `This takes about ${requests} requests on your ${provider.name} key.`
              : provider
                ? ""
                : freeLeft <= 0
                  ? "Today’s free ones are gone. Sign in for more, it’s free."
                  : tooMany
                    ? `Pick ${FREE_LIMITS.items}, or sign in for ${count}. Both are free.`
                    : cutShort
                      ? `Free up to page ${upTo}. Sign in to cover the rest, that’s free too.`
                      : `Free without signing in. ${freeLeft} left today.`}
      </p>
    </form>
  );

  return (
    <div className="px-4 pt-3 pb-8 beside:px-5 beside:pt-4">
      {!hasResult && !progress && (
        <div className="rise mb-4">
          <h2 className="text-heading font-semibold">{WORDS[kind].title}</h2>
        </div>
      )}
      {error && (
        <p role="alert" className="mb-5 text-ui text-bad">
          {error}
        </p>
      )}

      {summary && (
        <article>
          <h2 className="mb-3 text-heading font-semibold">Summary</h2>
          <AnswerText raw={summary} checker={checker} onJump={onJump} current={current} />
          {cutAt > 0 && !progress && <p className="mt-3 text-note text-quiet">This covers the text up to page {cutAt}.</p>}
          {!progress && <Copy text={() => parseAnswer(summary, checker).map((s) => (s.type === "text" ? s.text : s.source.found ? ` (page ${s.source.page})` : "")).join("").replace(/ +/g, " ")} />}
        </article>
      )}
      {cards.length > 0 && (
        <Deck
          key={run}
          cards={cards}
          title="Flashcards"
          onJump={onJump}
          onNext={onNext}
          expected={expected}
          actions={
            <ExportMenu
              cards={cards.map(({ question, answer, source }) => ({ question, answer, quote: source.quote, source: `${pdfName}, page ${source.page}` }))}
              name={pdfName.replace(/\.pdf$/i, "")}
            />
          }
        />
      )}
      {quiz.length > 0 && <Quiz key={run} questions={quiz} title="Quiz" onJump={onJump} onNext={onNext} expected={expected} />}

      {waiting && <div className={hasResult ? "mt-7" : ""}>{waiting}</div>}
      {!progress && <div className={hasResult ? "mt-9 border-t border-line pt-6" : ""}>{controls}</div>}
    </div>
  );
}
