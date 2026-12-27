import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Reading } from "../brand";
import { ArrowUpIcon, CheckIcon, CopyIcon, StopIcon, XIcon } from "../components/icons";
import AnswerText from "./AnswerText";
import { fitToText, putKeyboardAway } from "./field";
import Waiting from "./Waiting";
import { ask as askOnKey, shortName, steppedIn, type Wait } from "./lib/ask";
import { backUp, parseAnswer, type QuoteChecker, type Source } from "./lib/citations";
import { count } from "./lib/count";
import { askFree, FreeUnavailable, spendFree, USED_UP } from "./lib/free";
import { FREE_BUDGET, FREE_LIMITS } from "./lib/limits";
import { askMessages } from "./lib/prompt";
import { AiError, freeLeftToday, providerById, type Connection } from "./lib/providers";
import type { PdfIndex } from "./lib/search";
import { estimateTokens } from "./lib/text";
import { useNewestOnTop } from "./newest";

interface Turn {
  question: string;
  about?: string;
  answer: string;
  /** The AI quoted nothing, so the page links are ours. */
  ours?: boolean;
  state: "thinking" | "writing" | "done" | "stopped" | "failed";
  /** Set while we wait for a limit to pass. */
  wait?: Wait | null;
  /** Another model answered, and why. */
  switched?: string;
  error?: string;
}

const STARTERS = ["What is this about?", "List the main facts and numbers", "What should I pay attention to?"];
const withoutSources = (s: string) => s.replace(/\[\[[^\]]*\]\]/g, "").slice(0, 1500);
/** What the AI gets when you select a passage and ask about it. */
const withPassage = (question: string, about: string | undefined, room: number) =>
  about ? `About this passage: “${about.slice(0, Math.max(0, room - question.length - 30))}”\n${question}` : question;

interface Props {
  active: boolean;
  /** Where the question box goes: the panel's foot, so it never scrolls away. */
  foot: HTMLElement | null;
  index: PdfIndex;
  /** How many pages have next to no text. */
  silent: number[];
  checker: QuoteChecker;
  connection: Connection | null;
  freeLeft: number;
  about: string | null;
  current: Source | null;
  onAbout: (text: string | null) => void;
  onAsk: () => void;
  onFreeUsed: () => void;
  onNeedKey: (reason?: string) => void;
  /** The key stopped working. Sign out, and ask to sign in again. */
  onKeyEnded: (reason: string) => void;
  onJump: (s: Source) => void;
  onArrive: (s: Source) => void;
  onEvidence: (s: Source[]) => void;
}

export default function AskPane({ active, foot, index, silent, checker, connection, freeLeft, about, current, onAbout, onAsk, onFreeUsed, onNeedKey, onKeyEnded, onJump, onArrive, onEvidence }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const stop = useRef<AbortController | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const newest = useNewestOnTop(turns.length, turns.length < 2);
  const busy = turns.at(-1)?.state === "thinking" || turns.at(-1)?.state === "writing";

  useEffect(() => () => stop.current?.abort(), []);

  // OpenRouter counts your free requests for the day. Look again after each answer.
  const [today, setToday] = useState<{ left: number; of: number } | null>(null);
  useEffect(() => {
    let here = true;
    if (!connection) setToday(null);
    else if (!busy) void freeLeftToday(connection).then((t) => here && setToday(t));
    return () => void (here = false);
  }, [connection, busy]);

  useEffect(() => {
    if (about) field.current?.focus();
  }, [about]);

  // Grow the box with the question, up to about five lines.
  useEffect(() => fitToText(field.current), [draft, foot, active]);

  async function ask(text: string) {
    const typed = text.trim();
    if (!typed || busy) return;
    if (!connection && freeLeft <= 0) {
      setDraft(typed);
      count("limit");
      onNeedKey(USED_UP);
      return;
    }
    const passage = about ?? undefined;
    const patch = (change: Partial<Turn>) => setTurns((all) => all.map((t, i) => (i === all.length - 1 ? { ...t, ...change } : t)));
    const earlier = turns.filter((t) => t.state === "done");
    setTurns([...turns, { question: typed, about: passage, answer: "", state: "thinking" }]);
    setDraft("");
    putKeyboardAway(field.current);
    onAbout(null);
    onAsk();
    const abort = (stop.current = new AbortController());
    let shown = false;
    const onText = (answer: string) => {
      patch({ answer, state: "writing" });
      if (shown) return;
      const first = parseAnswer(answer, checker).find((s) => s.type === "source" && s.source.found);
      if (first?.type === "source") {
        shown = true;
        onArrive(first.source);
      }
    };
    let sent: { page: number }[] = [];
    const pageCount = index.pages.length;
    const previous = earlier.at(-1)?.question;
    try {
      let answer: string;
      if (connection) {
        const question = withPassage(typed, passage, 6000);
        const { budget, room } = providerById(connection.provider);
        const history = earlier.slice(-2).flatMap((t) => [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: withoutSources(t.answer) },
        ]);
        // On a small plan, a long question and what we said before take space from the pages.
        const spoken = estimateTokens([question, ...history.map((m) => m.content)].join("\n"));
        const { passages, whole } = index.contextFor(question, budget - spoken, previous);
        sent = passages;
        const messages = askMessages({ question, passages, whole, pageCount, history });
        answer = await askOnKey(connection, messages, {
          maxTokens: room ?? 4000,
          signal: abort.signal,
          onText,
          onWait: (wait) => patch({ wait }),
          onModel: (model) => steppedIn(connection, model) && patch({ switched: `${shortName(connection.model)} was full, so ${shortName(model)} answered.` }),
        });
      } else {
        const question = withPassage(typed, passage, FREE_LIMITS.questionChars);
        const { passages, whole } = index.contextFor(question, FREE_BUDGET.ask, previous);
        sent = passages;
        answer = await askFree({ kind: "ask", question, passages, whole, pageCount }, onText, abort.signal);
        spendFree();
        onFreeUsed();
      }
      const seen = new Set(sent.map((p) => p.page));
      const done = backUp(answer, checker, index.pages.filter((p) => seen.has(p.page)));
      patch({ ...done, state: "done" });
      count("ask");
      const sources = parseAnswer(done.answer, checker).flatMap((s) => (s.type === "source" && s.source.found ? [s.source] : []));
      onEvidence(sources);
      if (!shown && sources[0]) onArrive(sources[0]);
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        patch({ state: "stopped" });
      } else if (err instanceof FreeUnavailable || (err instanceof AiError && err.kind === "key")) {
        // Not a failure. Put the question back and offer to sign in.
        setTurns((all) => all.slice(0, -1));
        setDraft(typed);
        onAbout(passage ?? null);
        onFreeUsed();
        count("limit");
        if (err instanceof AiError) onKeyEnded(err.message);
        else onNeedKey(err.message);
      } else {
        patch({ state: "failed", error: (err as Error).message });
        count("failed");
      }
    }
  }

  function retry(turn: Turn) {
    setTurns(turns.slice(0, -1));
    setDraft(turn.question);
    onAbout(turn.about ?? null);
    field.current?.focus();
  }

  return (
    <div className="px-4 pt-3 pb-5 beside:px-5 beside:pt-4">
      {turns.length === 0 && (
        <div className="rise">
          <h2 className="text-heading font-semibold">Ask anything about it</h2>
          <div className="mt-3.5 flex flex-col items-start gap-2">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => void ask(s)} className="ask min-h-10">
                {s}
              </button>
            ))}
          </div>
          {silent.length > 1 && silent.length >= index.pages.length / 4 && (
            <p className="mt-5 max-w-[24rem] text-note text-quiet">
              {silent.length === index.pages.length ? "The pages have" : `${silent.length} of the ${index.pages.length} pages have`} little or no text. If they’re scans, the AI can’t read them.
            </p>
          )}
        </div>
      )}
      {turns.map((t, i) => {
        const isLast = i === turns.length - 1;
        return (
          <article key={i} ref={isLast ? newest.ref : undefined} className="pt-3 pb-8 first:pt-1" style={isLast ? newest.style : undefined}>
            {t.about && <blockquote className="hang mb-2 line-clamp-3 font-doc text-ui text-quiet">“{t.about}”</blockquote>}
            <h2 className="text-heading font-semibold [overflow-wrap:anywhere]">{t.question}</h2>
            <div className="mt-2.5" aria-live="polite" aria-busy={isLast && busy}>
              {t.answer && <AnswerText raw={t.answer} checker={checker} onJump={onJump} current={current} />}
              {t.state === "thinking" && (
                <p className="rise flex items-center gap-3 text-ui text-quiet">
                  <Reading />
                  {/* one flex child, so the text wraps as text */}
                  <span>{t.wait && connection ? <Waiting key={t.wait.until} wait={t.wait} name={providerById(connection.provider).name} /> : "Reading the pages that match"}</span>
                </p>
              )}
              {t.state === "stopped" && <p className="mt-2 text-ui text-quiet">Stopped.</p>}
              {t.state === "failed" && (
                <div role="alert" className="mt-2 text-ui">
                  <p className="text-bad">{t.error}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn btn-sm btn-quiet" onClick={() => retry(t)}>
                      Edit and retry
                    </button>
                    {connection && (
                      <button type="button" className="btn btn-sm btn-quiet" onClick={() => onNeedKey()}>
                        Change model
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            {t.ours && (
              <p className="mt-3 text-note text-quiet">
                {hasSource(t.answer, checker) ? "The AI gave no quotes, so we looked up the nearest lines. Read them before you trust this." : "The AI gave no quotes, and no line in your PDF comes close. Check this one yourself."}
              </p>
            )}
            {t.state === "done" && t.switched && <p className="mt-3 text-note text-quiet">{t.switched}</p>}
            {t.state === "done" && <Copy text={() => asPlainText(t, checker)} />}
          </article>
        );
      })}

      {foot &&
        active &&
        createPortal(
          <form
            className="px-4 pb-3 beside:px-5 beside:pt-2 beside:pb-4"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
          >
            {about && (
              <div className="rise mb-2 flex items-start gap-2 rounded-box bg-well py-2 pr-1.5 pl-3.5">
                <p className="hang line-clamp-2 min-w-0 flex-1 py-1 font-doc text-note text-soft">“{about}”</p>
                <button type="button" onClick={() => onAbout(null)} className="btn-icon !h-8 !w-8" aria-label="Don’t ask about this passage">
                  <XIcon />
                </button>
              </div>
            )}
            <div className="composer">
              <textarea
                ref={field}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(draft);
                  }
                }}
                rows={1}
                enterKeyHint="send"
                maxLength={connection ? 4000 : FREE_LIMITS.questionChars - (about ? 120 : 0)}
                aria-label="Your question"
                placeholder={about ? "Ask about this passage" : "Ask about this PDF"}
              />
              {busy ? (
                <button type="button" onClick={() => stop.current?.abort()} className="btn btn-primary !h-10 !w-10 !px-0" aria-label="Stop">
                  <StopIcon />
                </button>
              ) : (
                <button type="submit" disabled={!draft.trim()} className="btn btn-primary !h-10 !w-10 !px-0" aria-label="Ask">
                  <ArrowUpIcon />
                </button>
              )}
            </div>
            <p className="mt-2 text-note leading-snug text-quiet">
              {connection ? (
                today ? `${today.left} of ${today.of} free questions left today` : "AI makes mistakes. Check the marked line."
              ) : (
                <>
                  {freeLeft > 0 ? `${freeLeft} free ${freeLeft === 1 ? "question" : "questions"} left today. ` : "Today’s free questions are used. "}
                  <button type="button" onClick={() => onNeedKey()} className="link">
                    Sign in for more
                  </button>
                </>
              )}
            </p>
          </form>,
          foot,
        )}
    </div>
  );
}

const hasSource = (answer: string, checker: QuoteChecker) => parseAnswer(answer, checker).some((s) => s.type === "source");

/** The answer with page numbers in brackets, ready to paste into notes. */
function asPlainText(turn: Turn, checker: QuoteChecker): string {
  const answer = parseAnswer(turn.answer, checker)
    .map((s) => (s.type === "text" ? s.text : !s.source.found ? " (not in the PDF)" : ` (page ${s.source.page}${s.source.exact ? "" : ", close match"})`))
    .join("")
    .replace(/ +/g, " ")
    .replace(/\*\*/g, "");
  return `${turn.question}\n\n${answer.trim()}\n`;
}

export function Copy({ text }: { text: () => string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text()).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        });
      }}
      className="mt-3 -ml-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-note font-medium text-quiet transition-colors hover:text-ink"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span aria-live="polite">{copied ? "Copied" : "Copy with page numbers"}</span>
    </button>
  );
}
