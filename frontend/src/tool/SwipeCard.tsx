import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { project, SpeedTracker, Spring, TOSS } from "./lib/spring";

export interface SwipeHandle {
  /** Send the card off to the right (knew it) or the left (missed it). */
  leave: (right: boolean) => void;
}

interface Props {
  ref?: Ref<SwipeHandle>;
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  /** Only the top card of a stack answers to a finger. */
  live: boolean;
  onFlip: () => void;
  onGone: (right: boolean) => void;
}

const THROW = 110; // how far a card has to be heading to count as thrown
const SLOP = 5; // how far a finger moves before we say which way it's going
const SPEED = 1500; // px a second when a button throws it

/** Tap to flip. Drag it and it follows; let go and it flies on or comes back. */
export default function SwipeCard({ ref, front, back, flipped, live, onFlip, onGone }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const spring = useRef<Spring>(null);
  const leaving = useRef(false);
  const drag = useRef<{ id: number; x: number; from: number; moving: boolean; speed: SpeedTracker } | null>(null);
  // The list may grow while a card is in the air, so call the newest one.
  const gone = useRef(onGone);
  gone.current = onGone;

  useEffect(() => {
    spring.current = new Spring(0, (x) => {
      const el = box.current;
      if (!el) return;
      el.style.transform = x ? `translate3d(${x}px, ${Math.abs(x) / 18}px, 0) rotate(${x / 24}deg)` : "";
      el.style.setProperty("--pull", String(Math.max(-1, Math.min(1, x / 90))));
    });
    return () => spring.current?.stop();
  }, []);

  // A thumb moves in an arc. An iPhone scrolls with the drift, by a single pixel, and
  // then takes the finger away from us. So a finger that heads sideways is ours alone.
  useEffect(() => {
    const el = box.current!;
    let [x, y, sideways] = [0, 0, null as boolean | null];
    const start = (e: TouchEvent) => {
      [x, y, sideways] = [e.touches[0].clientX, e.touches[0].clientY, null];
    };
    const move = (e: TouchEvent) => {
      const across = Math.abs(e.touches[0].clientX - x);
      const down = Math.abs(e.touches[0].clientY - y);
      if (sideways === null && Math.max(across, down) >= SLOP) sideways = across >= down;
      if (sideways && e.touches.length === 1 && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
    };
  }, []);

  function leave(right: boolean, velocity = right ? SPEED : -SPEED) {
    if (leaving.current) return;
    leaving.current = true;
    const away = (box.current?.offsetWidth ?? 400) * 1.25 * (right ? 1 : -1);
    spring.current!.to(away, { velocity, feel: { damping: 1, response: 0.3 } });
    // The next card is dealt while this one is still on its way out.
    window.setTimeout(() => {
      gone.current(right);
      spring.current?.set(0);
      // A card you missed comes back, and starts at its first line again.
      box.current?.querySelectorAll(".flashcard-face").forEach((face) => (face.scrollTop = 0));
      leaving.current = false;
    }, 210);
  }
  useImperativeHandle(ref, () => ({ leave: (right) => leave(right) }));

  return (
    <div
      ref={box}
      className="flashcard h-full"
      onPointerDown={(e) => {
        if (!live || leaving.current || !e.isPrimary || (e.target as Element).closest("button, a")) return;
        const speed = new SpeedTracker();
        speed.add(e.clientX, e.timeStamp);
        drag.current = { id: e.pointerId, x: e.clientX, from: spring.current!.value, moving: false, speed };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        d.speed.add(e.clientX, e.timeStamp);
        if (!d.moving) {
          if (Math.abs(e.clientX - d.x) < 8) return;
          d.moving = true;
          d.x = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        spring.current!.set(d.from + e.clientX - d.x);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        drag.current = null;
        if (!d.moving) return onFlip();
        d.speed.add(e.clientX, e.timeStamp);
        const heading = spring.current!.value + project(d.speed.speed, 0.994);
        if (Math.abs(heading) > THROW) leave(heading > 0, d.speed.speed);
        else spring.current!.to(0, { velocity: d.speed.speed, feel: TOSS });
      }}
      onPointerCancel={() => {
        if (drag.current?.moving) spring.current!.to(0);
        drag.current = null;
      }}
    >
      <div className={`flashcard-turn ${flipped ? "turned" : ""}`}>
        {/* The side facing away is out of reach for screen readers and Tab. */}
        <div className="flashcard-face" inert={flipped}>
          {front}
        </div>
        <div className="flashcard-face back" inert={!flipped}>
          {back}
        </div>
      </div>
      <span className="flashcard-hint knew">Knew it</span>
      <span className="flashcard-hint missed">Missed it</span>
    </div>
  );
}

/** The top few cards of a pile, the first one on top. */
export function Pile({ children }: { children: { key: string | number; card: ReactNode }[] }) {
  return children
    .map((c, depth) => (
      <div
        key={c.key}
        className="absolute inset-0 origin-bottom transition-transform duration-500 ease-spring"
        style={{ transform: `translateY(${depth * 9}px) scale(${1 - depth * 0.045})`, zIndex: 3 - depth }}
        inert={depth > 0}
      >
        {c.card}
      </div>
    ))
    .reverse();
}
