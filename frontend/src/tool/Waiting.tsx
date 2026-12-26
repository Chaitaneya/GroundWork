import { useEffect, useState } from "react";
import type { Wait } from "./lib/ask";

/** Says why we're waiting and counts down. Screen readers hear it once. */
export default function Waiting({ wait, name }: { wait: Wait; name: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const left = (at: number) => Math.max(1, Math.ceil((wait.until - at) / 1000));
  const [first] = useState(left(now));
  const seconds = left(now);
  const why = wait.why === "limit" ? `Your ${name} plan needs a short break.` : `${name} is full right now.`;
  return (
    <>
      <span aria-hidden="true">
        {why} We’ll ask again in <span className="tabular-nums">{seconds}</span> {seconds === 1 ? "second" : "seconds"}.
      </span>
      <span className="sr-only">{`${why} We’ll ask again in ${first} seconds.`}</span>
    </>
  );
}
