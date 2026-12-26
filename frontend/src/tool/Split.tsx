import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { within } from "./lib/spring";
import { device } from "./lib/store";

const SAVED = "groundwork_side";
const MIN = 340;

/** Document and answers, with a bar between them you can drag. */
export default function Split({ children }: { children: [ReactNode, ReactNode] }) {
  const grid = useRef<HTMLElement>(null);
  const [side, setSide] = useState<number | null>(() => Number(device.getItem(SAVED)) || null);
  const [held, setHeld] = useState(false);
  const drag = useRef<{ x: number; from: number } | null>(null);
  const max = () => Math.min(760, innerWidth * 0.6);
  const width = () => (grid.current?.lastElementChild as HTMLElement | null)?.offsetWidth ?? 400;

  const keep = (px: number | null) => {
    setSide(px);
    if (px === null) device.removeItem(SAVED);
    else device.setItem(SAVED, String(Math.round(px)));
  };

  return (
    <main ref={grid} className="workspace" style={side ? ({ "--side": `${side}px` } as CSSProperties) : undefined}>
      {children[0]}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the answers"
        aria-valuenow={side ? Math.round(side) : undefined}
        aria-valuemin={MIN}
        aria-valuemax={760}
        tabIndex={0}
        data-held={held || undefined}
        className="divider"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, from: width() };
          setHeld(true);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          setSide(within(drag.current.from + drag.current.x - e.clientX, MIN, max(), 500));
        }}
        onPointerUp={() => {
          drag.current = null;
          setHeld(false);
          keep(Math.min(max(), Math.max(MIN, width())));
        }}
        onDoubleClick={() => keep(null)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowLeft" ? 24 : e.key === "ArrowRight" ? -24 : 0;
          if (by) keep(Math.min(max(), Math.max(MIN, width() + by)));
        }}
      />
      {children[1]}
    </main>
  );
}
