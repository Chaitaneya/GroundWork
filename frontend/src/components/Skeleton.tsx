import type { CSSProperties } from "react";

/** A single pulsing placeholder block. Compose a few of these into the rough
 *  shape of the real content so a loading page doesn't jump around once data
 *  arrives — sized and spaced like the thing it stands in for. */
export default function Skeleton({
  className = "",
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <div className={`animate-pulse rounded bg-edge/70 ${className}`} style={style} />;
}
