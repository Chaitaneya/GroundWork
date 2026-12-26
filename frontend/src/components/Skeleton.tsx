import type { CSSProperties } from "react";

/** Words that haven't arrived. A span, so with inline it can stand in for them
 *  inside a heading or a paragraph. */
export default function Skeleton({ className = "", style, inline }: { className?: string; style?: CSSProperties; inline?: boolean }) {
  return <span className={`${inline ? "inline-block" : "block"} animate-pulse rounded-full bg-well ${className}`} style={style} />;
}
