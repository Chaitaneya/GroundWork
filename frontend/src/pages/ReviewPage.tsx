import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, fetchFlashcardSources, fetchReviewQueue, reviewFlashcard, type Chunk, type QueueCard } from "../api";
import { Reading } from "../brand";
import { invalidate } from "../cache";
import Button from "../components/Button";
import { useToast } from "../components/Toast";
import { openAt } from "../find";
import { locatorLabel } from "../format";
import SwipeCard, { Pile, type SwipeHandle } from "../tool/SwipeCard";

type Rating = 1 | 2 | 3 | 4;
const RATINGS: { value: Rating; label: string; means: string }[] = [
  { value: 1, label: "Again", means: "I forgot" },
  { value: 2, label: "Hard", means: "It took effort" },
  { value: 3, label: "Good", means: "I knew it" },
  { value: 4, label: "Easy", means: "No effort" },
];

/** The page a card came from, looked up when you turn it over. */
function CardSource({ card }: { card: QueueCard }) {
  const [chunk, setChunk] = useState<Chunk | null>(null);
  useEffect(() => {
    let gone = false;
    fetchFlashcardSources(card.id).then((all) => !gone && setChunk(all[0] ?? null), () => {});
    return () => {
      gone = true;
    };
  }, [card.id]);
  if (!chunk) return null;
  return (
    <a
      href={`/documents/${chunk.document_id}?page=${chunk.page_number}`}
      target="_blank"
      rel="noreferrer"
      onClick={() => openAt(chunk.document_id, chunk.page_number, chunk.content)}
      className="chip rise !inline-block"
    >
      {locatorLabel(chunk.source_type, chunk.page_number)}
    </a>
  );
}

export default function ReviewPage() {
  const toast = useToast();
  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  const [error, setError] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const held = useRef<SwipeHandle>(null);
  const chosen = useRef<Rating | null>(null);

  useEffect(() => {
    fetchReviewQueue()
      .then(setQueue)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Your cards didn’t load. Check your connection and reload the page."));
  }, []);

  const rate = useCallback((value: Rating) => {
    chosen.current = value;
    held.current?.leave(value !== 1);
  }, []);

  /** The card has left. Save the rating, and bring the card back if that fails. */
  function gone(right: boolean) {
    const card = queue![0];
    const value = chosen.current ?? (right ? 3 : 1); // a swipe means Good or Again
    chosen.current = null;
    setQueue(queue!.slice(1));
    setDone((n) => n + 1);
    setFlipped(false);
    reviewFlashcard(card.id, value)
      .then(() => invalidate("dashboard"))
      .catch((err) => {
        toast.error(err instanceof ApiError ? err.message : "That rating didn’t save. Rate the card again.");
        setQueue((now) => [card, ...(now ?? [])]);
        setDone((n) => n - 1);
      });
  }

  // Space turns the card over, 1 to 4 rate it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        rate(Number(e.key) as Rating);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipped, rate]);

  if (error) return <p role="alert" className="card p-6 text-body text-bad">{error}</p>;
  if (!queue) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center" role="status" aria-label="Loading your cards">
        <Reading />
      </div>
    );
  }

  const card = queue[0];
  if (!card) {
    return (
      <div className="sheet rise mx-auto flex min-h-[26rem] max-w-2xl flex-col p-7 sm:p-10">
        <h1 className="max-w-[14ch] text-[clamp(2.25rem,5vw,3.75rem)] leading-[1] font-bold tracking-[-0.045em]">
          {done > 0 ? `${done} ${done === 1 ? "card" : "cards"} reviewed.` : "Nothing to review right now."}
        </h1>
        <p className="mt-4 max-w-[46ch] text-body">
          {done > 0 ? "Each one comes back when you’re about to need it." : "Make cards inside any topic, and they show up here when they’re due."}
        </p>
        <Button href={done > 0 ? "/dashboard" : "/subjects"} className="btn-lg mt-auto w-fit">
          {done > 0 ? "Back home" : "Open your subjects"}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col pt-2 sm:pt-6">
      <div className="flex items-center gap-3 px-1">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full origin-left rounded-full bg-ink transition-transform duration-500 ease-spring" style={{ transform: `scaleX(${done / (done + queue.length)})` }} />
        </div>
        <p className="text-note font-medium text-quiet">{queue.length} left</p>
      </div>
      <h1 className="mt-5 px-1 text-ui font-medium text-quiet">
        {card.topic_name}, {card.subject_name}
      </h1>

      <div className="relative mt-3 mb-9 h-[min(23rem,48dvh)] [perspective:1600px]">
        <Pile>
          {queue.slice(0, 3).map((c, depth) => ({
            key: c.id,
            card: (
              <SwipeCard
                ref={depth === 0 ? held : undefined}
                live={depth === 0}
                flipped={flipped && depth === 0}
                onFlip={() => setFlipped((f) => !f)}
                onGone={gone}
                front={<p className="text-[1.5rem] leading-[1.22] font-bold tracking-[-0.026em] text-balance whitespace-pre-wrap text-ink">{c.front}</p>}
                back={
                  <>
                    <p className="text-[1.1875rem] leading-relaxed whitespace-pre-wrap text-ink">{c.back}</p>
                    {c.origin === "ai" && flipped && depth === 0 && (
                      <p className="mt-4 min-h-6">
                        <CardSource card={c} />
                      </p>
                    )}
                  </>
                }
              />
            ),
          }))}
        </Pile>
      </div>

      {flipped ? (
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="How well did you know it?">
          {RATINGS.map((r) => (
            <button key={r.value} type="button" onClick={() => rate(r.value)} className={`btn !h-16 flex-col !gap-0 !px-1 ${r.value === 3 ? "btn-primary" : "btn-quiet"} !rounded-box`}>
              {r.label}
              <span className={`text-[0.6875rem] font-medium ${r.value === 3 ? "opacity-70" : "text-quiet"}`}>{r.means}</span>
            </button>
          ))}
        </div>
      ) : (
        <Button onClick={() => setFlipped(true)} className="!h-16 !rounded-box">Show the answer</Button>
      )}
      <p className="mt-4 text-center text-note text-quiet max-md:hidden">Space turns the card over. Keys 1 to 4 rate it.</p>
      <p className="mt-4 text-center text-note text-quiet md:hidden">Swipe right if you knew it, left if you forgot.</p>
    </div>
  );
}
