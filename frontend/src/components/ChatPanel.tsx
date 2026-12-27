import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ApiError, type ChatReply, type ChatSource } from "../api";
import { Reading } from "../brand";
import AnswerText from "../tool/AnswerText";
import { fitToText, putKeyboardAway } from "../tool/field";
import { useNewestOnTop } from "../tool/newest";
import { ArrowUpIcon, XIcon } from "./icons";

interface Turn {
  question: string;
  about?: string;
  reply?: ChatReply;
  error?: string;
}

interface Props {
  title: string;
  hint: string;
  starters: string[];
  placeholder: string;
  waiting: string;
  /** Where the question box goes. Without it, the box sits under the answers. */
  foot?: HTMLElement | null;
  /** A passage you selected in the document. */
  about?: string | null;
  onAbout?: (text: string | null) => void;
  onSend: (question: string, history: { role: "user" | "assistant"; content: string }[]) => Promise<ChatReply>;
  onReply?: (sources: ChatSource[]) => void;
  /** The link that shows where a passage is. */
  link: (source: ChatSource) => ReactNode;
}

const ROOM = 2000; // characters the server takes
// The library's AI sends its sources next to the answer, so there are no
// markers inside the text to check.
const NO_MARKERS = { check: (page: number, quote: string) => ({ quote, page, ranges: [], found: false, exact: false }) };

/** Questions and answers about one file, or about a whole topic. */
export default function ChatPanel({ title, hint, starters, placeholder, waiting, foot, about, onAbout, onSend, onReply, link }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const newest = useNewestOnTop(turns.length, turns.length < 2);
  const current = turns.at(-1);
  const busy = current !== undefined && !current.reply && !current.error;

  useEffect(() => {
    if (about) field.current?.focus();
  }, [about]);

  useEffect(() => fitToText(field.current), [draft, foot]);

  async function ask(text: string) {
    const typed = text.trim();
    if (!typed || busy) return;
    const passage = about ?? undefined;
    const question = passage ? `About this passage: “${passage.slice(0, ROOM - typed.length - 30)}”\n${typed}` : typed;
    const history = turns
      .filter((t) => t.reply)
      .slice(-3)
      .flatMap((t) => [
        { role: "user" as const, content: t.question },
        { role: "assistant" as const, content: t.reply!.answer.slice(0, 3000) },
      ]);
    setTurns([...turns, { question: typed, about: passage }]);
    setDraft("");
    putKeyboardAway(field.current);
    onAbout?.(null);
    const finish = (change: Partial<Turn>) => setTurns((all) => all.map((t, i) => (i === all.length - 1 ? { ...t, ...change } : t)));
    try {
      const reply = await onSend(question, history);
      finish({ reply });
      onReply?.(reply.sources);
    } catch (err) {
      finish({ error: err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again." });
    }
  }

  const composer = (
    <form
      className={foot === undefined ? "px-6 pb-5" : "px-4 pb-3 beside:px-5 beside:pt-2 beside:pb-4"}
      onSubmit={(e) => {
        e.preventDefault();
        void ask(draft);
      }}
    >
      {about && (
        <div className="rise mb-2 flex items-start gap-2 rounded-box bg-well py-2 pr-1.5 pl-3.5">
          <p className="hang line-clamp-2 min-w-0 flex-1 py-1 font-doc text-note text-soft">“{about}”</p>
          <button type="button" onClick={() => onAbout?.(null)} className="btn-icon !h-8 !w-8" aria-label="Don’t ask about this passage">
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
          maxLength={about ? 1000 : ROOM}
          aria-label="Your question"
          placeholder={about ? "Ask about this passage" : placeholder}
        />
        <button type="submit" disabled={busy || !draft.trim()} className="btn btn-primary !h-10 !w-10 !px-0" aria-label="Ask">
          <ArrowUpIcon />
        </button>
      </div>
      <p className="mt-2 text-note leading-snug text-quiet">AI can misread a page, so check it against the source.</p>
    </form>
  );

  return (
    <>
      <div className={foot === undefined ? "panel-scroll px-6 pt-6 pb-5" : "px-4 pt-3 pb-5 beside:px-5 beside:pt-4"}>
        {turns.length === 0 && (
          <div className="rise">
            <h2 className="text-heading font-semibold">{title}</h2>
            <p className="mt-1.5 max-w-[56ch] text-ui">{hint}</p>
            <div className="mt-5 flex flex-col items-start gap-2">
              {starters.map((s) => (
                <button key={s} type="button" onClick={() => void ask(s)} className="ask min-h-10">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <article key={i} ref={i === turns.length - 1 ? newest.ref : undefined} className="max-w-[68ch] pt-3 pb-8 first:pt-1" style={i === turns.length - 1 ? newest.style : undefined}>
            {t.about && <blockquote className="hang mb-2 line-clamp-3 font-doc text-ui text-quiet">“{t.about}”</blockquote>}
            <h2 className="text-heading font-semibold [overflow-wrap:anywhere]">{t.question}</h2>
            <div className="mt-2.5" aria-live="polite">
              {t.reply && (
                <div className="rise">
                  <AnswerText raw={t.reply.answer} checker={NO_MARKERS} onJump={() => {}} />
                  {t.reply.sources.length > 0 && (
                    <p className="mt-4 text-ui leading-loose text-quiet">
                      Read it on{" "}
                      {t.reply.sources.map((s, j) => (
                        <span key={j}>{link(s)} </span>
                      ))}
                    </p>
                  )}
                </div>
              )}
              {!t.reply && !t.error && (
                <p className="rise flex items-center gap-3 text-ui text-quiet">
                  <Reading />
                  {waiting}
                </p>
              )}
              {t.error && (
                <div role="alert" className="text-ui">
                  <p className="text-bad">{t.error}</p>
                  <button
                    type="button"
                    className="btn btn-sm btn-quiet mt-3"
                    onClick={() => {
                      setTurns(turns.filter((x) => x !== t));
                      setDraft(t.question);
                      onAbout?.(t.about ?? null);
                      field.current?.focus();
                    }}
                  >
                    Edit and retry
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      {foot === undefined ? composer : foot && createPortal(composer, foot)}
    </>
  );
}
