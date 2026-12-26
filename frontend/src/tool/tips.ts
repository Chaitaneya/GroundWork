// Three small tips. Each one shows once, when it helps, and then never again:
//   line     under the first answer that has a source
//   select   on the PDF, when you start reading it after a question
//   study    under a later answer
// There's no tour and nothing to click away.

import { useEffect, useState } from "react";

export type Tip = "line" | "select" | "study";
const NAME = "groundwork_tips";
/** On screen this long counts as seen, in milliseconds. */
const READ = 2500;

const seen = (): Tip[] => {
  try {
    return JSON.parse(localStorage.getItem(NAME) ?? "[]") as Tip[];
  } catch {
    return [];
  }
};

export const isNew = (tip: Tip) => !seen().includes(tip);

/** Done with this one. Also for people who found the thing by themselves. */
export function spend(tip: Tip) {
  if (isNew(tip)) localStorage.setItem(NAME, JSON.stringify([...seen(), tip]));
}

/** The tip you want to show, if it's still new to this visitor. */
export function useTip(wanted: Tip | null): Tip | null {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    const show = wanted && isNew(wanted) ? wanted : null;
    setTip(show);
    if (!show) return;
    const timer = setTimeout(() => spend(show), READ);
    return () => clearTimeout(timer);
  }, [wanted]);
  return tip;
}
