import type { CSSProperties, ReactNode } from "react";
import { parseAnswer, type QuoteChecker, type Source } from "./lib/citations";
import { BESIDE } from "./lib/layout";

interface Props {
  raw: string;
  checker: Pick<QuoteChecker, "check">;
  onJump: (s: Source) => void;
  /** The source on show in the document right now. */
  current?: Source | null;
  /** Let the words arrive one by one. For answers that didn't stream. */
  arrive?: boolean;
}

/** Shows an answer. Handles paragraphs, bullets, headings, bold and code, and
 *  nothing else: links and images from an AI are printed as plain text, so a
 *  hostile PDF can't make the page load or link to anything. */
export default function AnswerText({ raw, checker, onJump, current, arrive }: Props) {
  const sources: Source[] = [];
  let text = "";
  for (const part of parseAnswer(raw, checker)) {
    // The two characters we use as markers can't come from the AI.
    if (part.type === "text") text += part.text.replace(/[\uE000\uE001]/g, "");
    else text = `${text.trimEnd()}\uE000${sources.push(part.source) - 1}\uE001`;
  }

  let word = 0;
  const plain = (s: string): ReactNode =>
    arrive
      ? s.split(/(\s+)/).map((w, i) =>
          w.trim() ? (
            <span key={i} className="word" style={{ "--i": word++ } as CSSProperties}>
              {w}
            </span>
          ) : (
            w
          ),
        )
      : s;

  const chipFor = (bit: string): ReactNode => {
    const source = sources[Number(bit.slice(1, -1))];
    const chip = <SourceChip source={source} onJump={onJump} current={current?.page === source.page && current.quote === source.quote} />;
    return arrive ? (
      <span className="word" style={{ "--i": word++ } as CSSProperties}>
        {chip}
      </span>
    ) : (
      chip
    );
  };

  const inline = (line: string): ReactNode[] =>
    // The word before a page tag travels with it, so a tag never starts a line.
    line.split(/((?:[^\s\uE000\uE001]*)(?:\uE000\d+\uE001)+|\*\*[^*]+\*\*|`[^`]+`)/).map((bit, i) => {
      if (bit.includes("\uE000")) {
        const [before, ...tags] = bit.split(/(?=\uE000)/);
        const tail = before.startsWith("\uE000") ? "" : before;
        return (
          <span key={i} className="whitespace-nowrap">
            {plain(tail)}
            {(tail ? tags : [before, ...tags]).map((tag, j) => (
              <span key={j}> {chipFor(tag)}</span>
            ))}
          </span>
        );
      }
      if (/^\*\*[^*]+\*\*$/.test(bit)) return <strong key={i} className="font-semibold text-ink">{plain(bit.slice(2, -2))}</strong>;
      if (/^`[^`]+`$/.test(bit)) return <code key={i} className="rounded bg-well px-1 font-mono text-[0.88em]">{bit.slice(1, -1)}</code>;
      return <span key={i}>{plain(bit)}</span>;
    });

  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; start?: number; inner: boolean; items: ReactNode[] } | null = null;
  const closeList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={blocks.length} start={list.start} className={`space-y-2 pl-5 ${list.ordered ? "list-decimal" : "list-disc"} ${list.inner ? "ml-5" : ""} marker:text-quiet`}>
        {list.items}
      </Tag>,
    );
    list = null;
  };
  for (const printed of text.split("\n")) {
    const line = printed.trim();
    const item = /^(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      const ordered = item[2] !== undefined;
      if (list && list.ordered !== ordered) closeList();
      // A list inside a list step sits further in, and the steps after it
      // carry on counting.
      list ??= { ordered, start: ordered ? Number(item[2]) : undefined, inner: !ordered && /^\s{2,}/.test(printed), items: [] };
      list.items.push(<li key={list.items.length} className="pl-0.5">{inline(item[3])}</li>);
      continue;
    }
    if (!line) continue;
    closeList();
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    blocks.push(
      heading ? (
        <p key={blocks.length} className="pt-1 font-semibold text-ink">{inline(heading[1])}</p>
      ) : (
        <p key={blocks.length}>{inline(line)}</p>
      ),
    );
  }
  closeList();
  return <div className="space-y-3 text-body text-soft [overflow-wrap:anywhere]">{blocks}</div>;
}

/** On a phone the answers get shorter to make room for the page you asked for.
 *  This keeps in view what you tapped, and the button you need next. */
function stayInView(chip: HTMLElement) {
  const keep = chip.closest("[data-keep]");
  const block = keep && !matchMedia(BESIDE).matches ? "end" : "nearest";
  requestAnimationFrame(() => (keep ?? chip).scrollIntoView({ block, behavior: "smooth" }));
}

export function SourceChip({ source, onJump, current }: { source: Source; onJump: (s: Source) => void; current?: boolean }) {
  if (!source.found) {
    return (
      <span className="chip-missing" title={`The AI quoted “${source.quote}”, and those words aren’t in your PDF. Check this part yourself.`}>
        not in your PDF
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        onJump(source);
        stayInView(e.currentTarget);
      }}
      title={source.exact ? `“${source.quote}”` : `The AI didn’t copy this word for word. The closest line in your PDF: “${source.quote}”`}
      aria-label={`Show the ${source.exact ? "quote" : "closest line"} on page ${source.page}`}
      className={`chip ${source.exact ? "" : "close"} ${current ? "on" : ""}`}
    >
      Page {source.page}
      {!source.exact && ", close match"}
    </button>
  );
}
