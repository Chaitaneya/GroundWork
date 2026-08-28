import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Wordmark from "../components/Wordmark";

// The one settle curve used everywhere on this page — critically damped,
// no overshoot, same token as the rest of the app (index.css --ease-out).
// Cursor-tilt on the hero card is the one exception: that's a continuous,
// grabbable interaction, which is exactly what a spring is for.
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const DEMO_CARDS = [
  { tag: "Operating Systems", q: "What is the convoy effect in FCFS scheduling?", a: "Short processes pile up behind one long CPU-bound process, so average waiting time balloons.", page: 3 },
  { tag: "DBMS", q: "Which normal form removes partial dependencies?", a: "2NF — every non-key attribute must depend on the whole candidate key, not just part of it.", page: 12 },
  { tag: "Operating Systems", q: "Name the four Coffman conditions for deadlock.", a: "Mutual exclusion, hold and wait, no preemption, and circular wait — all four must hold at once.", page: 7 },
  { tag: "Networks", q: "Why is TCP called a reliable protocol?", a: "It numbers every byte, acknowledges receipt, and retransmits anything lost — delivery is guaranteed and in order.", page: 21 },
  { tag: "DBMS", q: "What problem does an index solve?", a: "It lets the database find rows without scanning the whole table — turning an O(n) lookup into O(log n).", page: 34 },
  { tag: "Data Structures", q: "When is a hash map the wrong choice?", a: "When you need ordering or range queries — hashing scatters keys, so a balanced tree fits better.", page: 9 },
];

/** The hero object: a real index card on the desk. Tilts toward the cursor
 *  (via motion values, so it never triggers a React re-render), flips through
 *  actual Q/As, and cites its page like a footnote. */
function IndexCardStack() {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const reduceMotion = useReducedMotion();

  // Tilt lives in motion values, smoothed by springs — updating these does
  // NOT re-render the component, which is what kills the lag on mouse move.
  const rx = useSpring(useMotionValue(0), { stiffness: 150, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 150, damping: 18 });
  const transform = useMotionTemplate`perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg)`;

  useEffect(() => {
    if (reduceMotion) return; // freeze on the initial card, unflipped — the "end state"
    const t = setInterval(() => {
      setFlipped((f) => {
        if (f) setI((n) => (n + 1) % DEMO_CARDS.length);
        return !f;
      });
    }, 3200);
    return () => clearInterval(t);
  }, [reduceMotion]);

  function onMove(e: React.MouseEvent) {
    if (reduceMotion) return;
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 12);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 12);
  }

  const card = DEMO_CARDS[i];
  const face =
    "ruled absolute inset-0 flex flex-col rounded-lg bg-card p-6 pt-3 text-ink shadow-[0_14px_36px_rgba(23,39,59,0.14)] [backface-visibility:hidden]";

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={() => {
        rx.set(0);
        ry.set(0);
      }}
      className="relative mx-auto aspect-[5/3] w-full max-w-md"
    >
      <motion.div style={{ transform }} className="relative h-full w-full [transform-style:preserve-3d]">
        {/* the rest of the deck */}
        <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-3 rounded-lg bg-[#E8ECF1]" />
        <div className="absolute inset-0 -translate-x-3 translate-y-2 -rotate-2 rounded-lg bg-[#F1F4F8]" />
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.6, ease: EASE_OUT }}
          className="relative h-full w-full [transform-style:preserve-3d]"
        >
          <div className={face}>
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] tracking-wide text-[#9AA6B8] uppercase">Question</p>
              <p className="font-mono text-[10px] tracking-wide text-blue uppercase">{card.tag}</p>
            </div>
            <p className="mt-3 font-display text-xl leading-snug font-semibold">{card.q}</p>
            <p className="mt-auto font-mono text-[11px] text-[#9AA6B8]">tap to flip</p>
          </div>
          <div className={`${face} [transform:rotateY(180deg)]`}>
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] tracking-wide text-[#9AA6B8] uppercase">Answer</p>
              <p className="font-mono text-[10px] tracking-wide text-blue uppercase">{card.tag}</p>
            </div>
            <p className="mt-3 text-base leading-snug">{card.a}</p>
            <p className="mt-auto self-start rounded border border-edge bg-[#F1F4F8] px-2 py-0.5 font-mono text-[11px] text-[#5B6B80]">
              your PDF · p. {card.page}
            </p>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}

/** The "differentiator" demo: a real passage flips into the flashcard it
 *  produced, citation and all. Plays once when scrolled into view; clicking
 *  the citation flips back to the highlighted source sentence. */
function SourceToCardDemo() {
  const reduceMotion = useReducedMotion();
  // Reduced motion sets the *initial* state to the end state (no autoplay) —
  // it must not keep overriding state on every render, or the citation
  // click (which toggles `flipped`) would have nothing to toggle.
  const [highlighted, setHighlighted] = useState(() => !!reduceMotion);
  const [flipped, setFlipped] = useState(() => !!reduceMotion);
  const timeoutRef = useRef<number | undefined>(undefined);
  const playedRef = useRef(false);

  useEffect(() => () => window.clearTimeout(timeoutRef.current), []);

  function playIntro() {
    if (reduceMotion || playedRef.current) return;
    playedRef.current = true;
    setHighlighted(true);
    timeoutRef.current = window.setTimeout(() => setFlipped(true), 900);
  }

  const flipDuration = reduceMotion ? 0 : 0.6;
  const face =
    "ruled absolute inset-0 flex flex-col justify-center overflow-hidden rounded-lg bg-card p-6 text-ink [backface-visibility:hidden]";

  return (
    <motion.div {...rise} onViewportEnter={playIntro} className="panel p-6">
      <div className="relative h-80 [perspective:1200px]">
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ duration: flipDuration, ease: EASE_OUT }}
          className="relative h-full w-full [transform-style:preserve-3d]"
        >
          <div className={face}>
            <p className="font-mono text-xs text-dust">from a real study session</p>
            <p className="mt-3 text-sm leading-relaxed text-dust">
              First-Come-First-Served scheduling runs processes in the order they
              arrive in the ready queue. This is simple to implement, but{" "}
              <span
                className={`mark rounded-sm transition-opacity duration-500 ${highlighted ? "opacity-100" : "opacity-0"}`}
              >
                it can cause the convoy effect, in which all other processes wait for
                one big process to release the CPU
              </span>
              .
            </p>
          </div>
          <div className={`${face} [transform:rotateY(180deg)]`}>
            <p className="font-mono text-[11px] tracking-wide text-dust uppercase">
              from a real study session
            </p>
            <p className="mt-3 font-medium text-ink">
              Which algorithm suffers from the convoy effect?
            </p>
            <p className="mt-2 text-sm leading-relaxed text-dust">
              FCFS — short processes pile up behind one long CPU-bound process,
              inflating average waiting time.
            </p>
            <button
              type="button"
              onClick={() => setFlipped(false)}
              className="cite mt-4 cursor-pointer self-start transition-colors hover:bg-edge"
            >
              p. 3
            </button>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

const rise = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: EASE_OUT },
};

const STEPS = [
  ["Upload the reading", "Drop in a lecture PDF, your notes, or plain text. GroundWork splits it into passages and indexes each one, so it can always point back to where something came from."],
  ["Generate with receipts", "Ask for notes, flashcards, or a quiz. Every item has to cite the passages it used — anything citing nothing, or citing something outside your material, is discarded before it reaches you."],
  ["Review what slips", "Rate a card and SM-2 sets its next due date. Topics where you're failing quizzes and forgetting cards get pushed to the front of the queue."],
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen text-chalk">
      {/* header with the merging wordmark */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-edge bg-desk/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Wordmark merge />
          <div className="flex items-center gap-3 text-sm">
            <Link to="/login" className="px-3 py-1.5 text-dust transition hover:text-ink">
              Sign in
            </Link>
            <Link to="/register" className="btn-marker px-4 py-1.5 text-sm">
              Get started
            </Link>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-32 pb-20 sm:pt-40 lg:grid-cols-2">
        <div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="font-mono text-xs tracking-[0.2em] text-dust uppercase"
          >
            For students who study from real material
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.08, ease: EASE_OUT }}
            className="mt-4 font-display text-[2.6rem] leading-[1.08] font-bold tracking-tight text-ink sm:text-6xl"
          >
            Flashcards with <span className="mark rounded-sm">receipts.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.18, ease: EASE_OUT }}
            className="mt-5 max-w-md text-lg leading-relaxed text-dust"
          >
            Upload your reading. GroundWork turns it into flashcards, notes, and
            quizzes — each one pinned to the page it came from. Click any citation
            and the document opens on that exact page.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.28, ease: EASE_OUT }}
            className="mt-8 flex flex-wrap items-center gap-3"
          >
            <Link to="/register" className="btn-marker px-6 py-3">
              Start studying free
            </Link>
            <a href="#how" className="btn-quiet px-6 py-3">
              How it works
            </a>
          </motion.div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4, ease: EASE_OUT }}
            className="mt-6 font-mono text-xs text-dust/80"
          >
            no card without a citation
          </motion.p>
        </div>
        <IndexCardStack />
      </section>

      {/* how it works — a real sequence, so numbers mean something */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-16">
        <motion.h2 {...rise} className="font-display text-3xl font-bold text-ink">
          Three steps, then the scheduler takes over
        </motion.h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map(([title, body], idx) => (
            <motion.div key={title} {...rise} className="panel p-6">
              <p className="font-mono text-xs text-dust">step {idx + 1} of 3</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-dust">{body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* the differentiator */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <motion.div {...rise}>
            <h2 className="font-display text-3xl font-bold text-ink">
              Ask it anything.
              <br />
              It answers <span className="mark rounded-sm">from the page.</span>
            </h2>
            <p className="mt-4 max-w-md leading-relaxed text-dust">
              Ask a question and GroundWork retrieves the relevant passages from
              your own uploads, then answers from those and nothing else. Every
              card, note, and answer carries a page reference — click it and the
              document opens right there, so checking its work costs one click
              instead of a search.
            </p>
          </motion.div>
          <SourceToCardDemo />
        </div>
      </section>

      {/* spaced repetition */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <motion.div {...rise} className="panel p-8">
          <h2 className="font-display text-3xl font-bold text-ink">
            Reviewed today. Then in 6 days. Then 15.
          </h2>
          <p className="mt-3 max-w-lg leading-relaxed text-dust">
            Those are the real intervals SM-2 produces for a card you rate "Good"
            four times running — not an illustration. Forget one and it resets to
            ten minutes. Miss quiz questions on a topic and its whole queue moves
            up. And if you already live in Anki, export any topic as CSV —
            citations come along.
          </p>
          <div className="mt-6 flex items-end gap-3">
            {[["1d", 12], ["6d", 36], ["15d", 60], ["38d", 96]].map(([label, h]) => (
              <div key={label} className="flex w-14 flex-col items-center gap-1.5">
                <motion.div
                  initial={{ height: 0 }}
                  whileInView={{ height: Number(h) }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full rounded-t bg-blue"
                />
                <span className="font-mono text-xs font-medium text-chalk">{label}</span>
              </div>
            ))}
            <p className="self-end pb-[1.625rem] font-mono text-xs text-dust/80">
              one card, rated "Good" four times
            </p>
          </div>
        </motion.div>
      </section>

      {/* what this actually is — the honest bit */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <motion.div {...rise} className="panel p-8">
          <h2 className="font-display text-3xl font-bold text-ink">
            Built in the open, limits and all
          </h2>
          <div className="mt-4 grid gap-6 text-sm leading-relaxed text-dust md:grid-cols-2">
            <p>
              GroundWork is one student's project, not a company. The retrieval, the
              citation checks, and the scheduler are all in the repo — if you'd rather
              read the code than take my word for how the grounding works, that's the
              point.
            </p>
            <p>
              One known limit: YouTube ingestion works when you run it yourself, but
              usually fails on the free hosting this demo sits on, because YouTube
              blocks cloud-provider IPs. PDFs and text are the reliable path here.
            </p>
          </div>
          <a
            href="https://github.com/Chaitaneya/GroundWork"
            target="_blank"
            rel="noreferrer"
            className="btn-quiet mt-6 inline-block px-5 py-2.5 text-sm"
          >
            Read the source on GitHub
          </a>
        </motion.div>
      </section>

      {/* CTA */}
      <section className="px-5 py-24 text-center">
        <motion.h2 {...rise} className="font-display text-4xl font-bold text-ink">
          Lay the <span className="mark rounded-sm">groundwork</span> tonight.
        </motion.h2>
        <motion.p {...rise} className="mx-auto mt-4 max-w-md leading-relaxed text-dust">
          Free, and it takes one PDF to see whether the citations hold up.
        </motion.p>
        <motion.div {...rise} className="mt-8">
          <Link to="/register" className="btn-marker px-8 py-4 text-lg">
            Create your free account
          </Link>
        </motion.div>
        <p className="mt-16 font-mono text-xs text-dust/70">
          GroundWork — study from your own pages. Built by Chaitanya Pareek ·{" "}
          <a
            href="https://github.com/Chaitaneya/GroundWork"
            target="_blank"
            rel="noreferrer"
            className="hover:text-blue hover:underline"
          >
            GitHub
          </a>
        </p>
      </section>
    </div>
  );
}
