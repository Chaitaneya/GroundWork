import { useState, type CSSProperties } from "react";
import { PauseIcon, PlayIcon, RepeatIcon } from "../../components/icons";

/** A paragraph of the sample PDF, word for word, and the page it's on. */
export const EXCERPT = {
  page: 2,
  text: "Temperature sets the pace. Dough at 24 to 27 degrees Celsius doubles in about 90 minutes. In a fridge at 4 degrees the same dough takes 12 to 18 hours, and the slow rise builds more flavour. Yeast dies at about 60 degrees, so never mix it with water that is too hot to touch.",
};
export const SCENES = [
  { question: "How long in the fridge?", answer: "12 to 18 hours.", line: "the same dough takes 12 to 18 hours" },
  { question: "Can I use hot water?", answer: "No. Yeast dies at about 60 degrees.", line: "Yeast dies at about 60 degrees" },
];

const LETTER = 42; // milliseconds
const WORD = 70;

/** When each thing happens: the question gets typed, the answer comes, then
 *  the line lights up. */
const TIMES = SCENES.reduce<{ start: number; answer: number; tag: number; line: number; end: number }[]>((all, { question, answer }) => {
  const start = (all.at(-1)?.end ?? 350) + 350;
  const says = start + question.length * LETTER + 550;
  const tag = says + answer.split(" ").length * WORD + 80;
  return [...all, { start, answer: says, tag, line: tag + 120, end: tag + 2500 }];
}, []);

const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

/** Two questions to the sample file, in about eight seconds, without sound.
 *  Plays once when you reach it. Without scripts, or with less motion, it shows
 *  the first one finished. The timing runs in CSS (.demo in index.css). */
export default function SilentDemo() {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<"playing" | "paused" | "done">("playing");
  const [first, second] = SCENES;
  const pieces = EXCERPT.text.split(new RegExp(`(${first.line}|${second.line})`));

  const [label, Icon] = state === "done" ? (["Play the demo again", RepeatIcon] as const) : state === "paused" ? (["Play the demo", PlayIcon] as const) : (["Pause the demo", PauseIcon] as const);
  const press = () => {
    if (state === "done") setRun(run + 1);
    setState(state === "playing" ? "paused" : "playing");
  };

  return (
    <figure data-reveal data-paused={state === "paused" || undefined} className="demo relative">
      <div
        key={run}
        role="img"
        aria-label={`Example with the sample PDF. ${SCENES.map((s) => `You ask “${s.question}” and get “${s.answer}”`).join(" ")} Each time, the line on page ${EXCERPT.page} gets marked.`}
        className="overflow-hidden rounded-box shadow-[var(--shadow-page)]"
      >
        <div className="bg-white px-[clamp(1.125rem,5cqi,1.75rem)] pt-4 pb-6 text-[#2a2f37]">
          <p className="flex justify-between text-note text-[#5f6775]">
            <span>How bread rises.pdf</span>
            <span>p. {EXCERPT.page}</span>
          </p>
          <p className="mt-4 font-doc text-[0.9375rem] leading-[1.72]">
            {pieces.map((piece, i) => {
              const scene = SCENES.findIndex((s) => s.line === piece);
              if (scene < 0) return piece;
              const until = scene === 0 ? TIMES[0].end : undefined;
              return (
                <span
                  key={i}
                  className="demo-line line"
                  style={{ ...at(TIMES[scene].line), ...(until ? { "--until": `${until}ms` } : {}) } as CSSProperties}
                  onAnimationEnd={scene === SCENES.length - 1 ? () => setState("done") : undefined}
                >
                  {piece}
                </span>
              );
            })}
          </p>
        </div>
        <div className="grid bg-sheet px-[clamp(1.125rem,5cqi,1.75rem)] pt-4 pb-5 shadow-[inset_0_1px_0_var(--color-line)]">
          {SCENES.map(({ question, answer }, i) => (
            <div key={question} className="demo-scene [grid-area:1/1]" style={{ "--until": `${TIMES[i].end}ms` } as CSSProperties}>
              <p className="text-ui font-semibold text-ink">
                {[...question].map((letter, n) => (
                  <span key={n} className="demo-letter" style={at(TIMES[i].start + n * LETTER)}>
                    {letter}
                  </span>
                ))}
              </p>
              <p className="mt-1 pr-10 text-ui">
                {answer.split(" ").map((word, n) => (
                  <span key={n} className="demo-word" style={at(TIMES[i].answer + n * WORD)}>
                    {word}{" "}
                  </span>
                ))}
                <span className="demo-word" style={at(TIMES[i].tag)}>
                  <span className="chip">p. {EXCERPT.page}</span>
                </span>
              </p>
            </div>
          ))}
        </div>
      </div>
      <button type="button" onClick={press} className="demo-button btn-icon absolute right-2 bottom-2 !h-9 !w-9" aria-label={label} title={label}>
        <Icon className="h-4 w-4" />
      </button>
    </figure>
  );
}
