// Three signs on the first page, in ballpoint: sign in here, pick a tool, put
// your PDF here. That's the whole tutorial.

import type { CSSProperties, ReactNode } from "react";

interface Drawing {
  text: ReactNode;
  /** Shaft first, then the head. */
  arrow: [string, string];
  size: [number, number];
  /** Arrow before or after the words. */
  first?: boolean;
  at: string;
}

/** Each sign has a wide version beside its target, and a small one for phones.
 *  The sign-in note stays small a little longer, or it would touch the headline. */
const SIGNS: Record<"signin" | "tools" | "drop", { delay: number; wide: Drawing; small: Drawing }> = {
  drop: {
    delay: 250,
    wide: { text: <>Put your<br />PDF here</>, arrow: ["M3 5c12 26 42 36 76 24", "M63 17l17 11-12 17"], size: [84, 46], at: "right-[calc(100%+1.375rem)] top-[30%] -rotate-3 items-end gap-1.5" },
    small: { text: "Put your PDF here", arrow: ["M3 4c17 1 27 9 28 27", "M22 23l9 9 8-10"], size: [40, 34], at: "left-1/2 top-3 -translate-x-1/2 -rotate-2 items-start gap-2" },
  },
  tools: {
    delay: 900,
    wide: { text: <>make flashcards<br />and quizzes too</>, arrow: ["M62 27C44 35 21 30 5 14", "M7 33L4 13l19 4"], size: [64, 38], first: true, at: "left-[calc(100%+1.125rem)] -top-1 rotate-2 items-start gap-2.5" },
    small: { text: "flashcards and quizzes too", arrow: ["M22 27C9 26 4 16 7 4", "M1 12L7 3l9 7"], size: [24, 29], first: true, at: "right-1 top-[calc(100%+0.4375rem)] -rotate-1 items-end gap-1.5" },
  },
  signin: {
    delay: 1500,
    wide: { text: <>Sign in here,<br />it’s free</>, arrow: ["M3 45c31 4 56-10 63-40", "M53 16L67 3l6 18"], size: [74, 52], at: "right-9 top-[calc(100%+0.25rem)] -rotate-2 items-end gap-2" },
    small: { text: "Sign in here, it’s free", arrow: ["M2 25c14 1 23-7 24-21", "M17 12l10-10 6 12"], size: [34, 28], at: "right-5 top-[calc(100%+0.3125rem)] -rotate-1 items-end gap-1.5" },
  },
};

export default function Sign({ to }: { to: keyof typeof SIGNS }) {
  const { delay, wide, small } = SIGNS[to];
  const draw = ({ text, arrow, size: [w, h], first, at }: Drawing, show: string) => {
    const svg = (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {arrow.map((d) => (
          <path key={d} d={d} pathLength={1} />
        ))}
      </svg>
    );
    return (
      <p className={`sign ${at} ${show}`} style={{ "--delay": `${delay}ms` } as CSSProperties}>
        {first && svg}
        <span>{text}</span>
        {!first && svg}
      </p>
    );
  };
  return (
    <>
      {draw(wide, to === "signin" ? "max-[1100px]:hidden" : "max-lg:hidden")}
      {draw(small, `!text-[1.625rem] ${to === "signin" ? "min-[1100px]:hidden" : "lg:hidden"}`)}
    </>
  );
}
