import { useRef, useState, type ReactNode } from "react";
import { UndoIcon } from "../components/icons";
import { SourceChip } from "./AnswerText";
import type { Source } from "./lib/citations";
import type { Card } from "./lib/study";
import SwipeCard, { Pile, type SwipeHandle } from "./SwipeCard";

interface Props {
  cards: Card[];
  title: ReactNode;
  onJump: (s: Source) => void;
  /** Extra controls next to the title, such as export. */
  actions?: ReactNode;
  /** How many there will be, while the AI is still writing. */
  expected?: number;
  /** You moved on to the next card. */
  onNext?: () => void;
}

/** A round of flashcards. Tap to flip. Swipe right if you knew it, left if you
 *  didn't. Missed cards go to the back until you know them. */
export default function Deck({ cards, title, onJump, actions, expected, onNext }: Props) {
  const [queue, setQueue] = useState(() => cards.map((_, i) => i));
  const [dealt, setDealt] = useState(cards.length);
  const [missed, setMissed] = useState<number[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [past, setPast] = useState<{ queue: number[]; missed: number[] }[]>([]);
  const top = queue[0];

  // Cards can still be arriving while you study.
  if (cards.length > dealt) {
    setQueue([...queue, ...cards.map((_, i) => i).slice(dealt)]);
    setDealt(cards.length);
  }

  const held = useRef<SwipeHandle>(null);
  const grade = (knew: boolean) => held.current?.leave(knew);
  function gone(knew: boolean) {
    setPast([...past, { queue, missed }]);
    setQueue(knew ? queue.slice(1) : [...queue.slice(1), top]);
    if (!knew && !missed.includes(top)) setMissed([...missed, top]);
    setFlipped(false);
    onNext?.();
  }

  function undo() {
    const last = past.at(-1);
    if (!last) return;
    setQueue(last.queue);
    setMissed(last.missed);
    setPast(past.slice(0, -1));
    setFlipped(false);
  }

  function again(only: number[]) {
    setQueue(only);
    setMissed([]);
    setPast([]);
    setFlipped(false);
  }

  const known = dealt - new Set(queue).size;
  const total = Math.max(expected ?? 0, dealt);

  const header = (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 className="text-heading font-semibold">{title}</h2>
      <div className="flex items-center gap-1">
        {past.length > 0 && (
          <button type="button" onClick={undo} className="btn-icon -my-0.5" aria-label="Undo" title="Undo">
            <UndoIcon className="h-5 w-5" />
          </button>
        )}
        {actions}
      </div>
    </div>
  );

  const bar = (
    <div className="mt-3 flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-well">
        <div className="h-full origin-left rounded-full bg-brand transition-transform duration-500 ease-spring" style={{ transform: `scaleX(${known / total})` }} />
      </div>
      <span className="text-note font-medium text-quiet">
        {known} of {total}
      </span>
    </div>
  );

  if (top === undefined && expected) {
    return (
      <div>
        {header}
        {bar}
        <p className="mt-6 text-ui text-quiet">You’re quicker than the AI. The next card is on its way.</p>
      </div>
    );
  }
  if (top === undefined) {
    return (
      <div>
        {header}
        <div className="rise mt-4 rounded-box bg-well p-6">
          <p className="title">
            {dealt - missed.length} of {dealt}
          </p>
          <p className="mt-1 text-body">
            {missed.length === 0 ? "You knew all of them the first time." : "known the first time. These are worth another look:"}
          </p>
          {missed.length > 0 && (
            <ul className="mt-4 space-y-2.5 text-ui text-ink">
              {missed.map((i) => (
                <li key={i}>
                  {cards[i].question} <SourceChip source={cards[i].source} onJump={onJump} />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            {missed.length > 0 && (
              <button type="button" onClick={() => again(missed)} className="btn btn-primary">
                Study those again
              </button>
            )}
            <button type="button" onClick={() => again(cards.map((_, i) => i))} className="btn btn-quiet">
              Start over
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" && flipped) grade(true);
        if (e.key === "ArrowLeft" && flipped) grade(false);
      }}
    >
      {header}
      {bar}

      <div data-keep>
        <div className="relative mt-4 mb-6 h-48 [perspective:1400px] beside:mt-5 beside:mb-7 beside:h-60">
          <Pile>
            {queue.slice(0, 3).map((i, depth) => ({
              key: i,
              card: (
                <SwipeCard
                  ref={depth === 0 ? held : undefined}
                  live={depth === 0}
                  flipped={flipped && depth === 0}
                  onFlip={() => setFlipped(!flipped)}
                  onGone={gone}
                  front={<p className="text-[1.1875rem] leading-snug font-semibold tracking-[-0.016em] text-balance text-ink">{cards[i].question}</p>}
                  back={
                    <>
                      <p className="text-[1.0625rem] leading-relaxed text-ink">{cards[i].answer}</p>
                      <p className="mt-3">
                        <SourceChip source={cards[i].source} onJump={onJump} />
                      </p>
                    </>
                  }
                />
              ),
            }))}
          </Pile>
        </div>

        {flipped ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => grade(false)} className="btn btn-quiet">
              Missed it
            </button>
            <button type="button" onClick={() => grade(true)} className="btn btn-primary">
              Knew it
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setFlipped(true)} className="btn btn-quiet w-full">
            Show the answer
          </button>
        )}
      </div>
    </div>
  );
}
