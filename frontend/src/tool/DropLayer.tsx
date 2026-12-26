import { useEffect, useRef, useState } from "react";
import { Spring } from "./lib/spring";

export interface ReadingState {
  name: string;
  done: number;
  total: number;
}

const LINES = [62, 0, 100, 94, 98, 88, 100, 72, 0, 96, 100, 91, 97, 54];

/** A blank sheet that waits for your file, leans toward the pointer while you
 *  drag, and fills with lines while the browser reads. */
export default function DropLayer({ over, reading }: { over: boolean; reading: ReadingState | null }) {
  const sheet = useRef<HTMLDivElement>(null);
  const show = over || reading !== null;
  const [mounted, setMounted] = useState(false);

  // Stay on screen long enough to leave gracefully.
  useEffect(() => {
    if (show) return setMounted(true);
    const timer = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(timer);
  }, [show]);

  useEffect(() => {
    if (!mounted) return;
    let x = 0;
    let y = 0;
    const place = () => {
      if (sheet.current) {
        sheet.current.style.transform = `perspective(900px) translate3d(${x}px, ${y}px, 0) rotateY(${x / 9}deg) rotateX(${-y / 9}deg)`;
      }
    };
    const sx = new Spring(0, (v) => ((x = v), place()));
    const sy = new Spring(0, (v) => ((y = v), place()));
    const lean = (e: DragEvent) => {
      sx.to((e.clientX / innerWidth - 0.5) * 64);
      sy.to((e.clientY / innerHeight - 0.5) * 48);
    };
    const settle = () => {
      sx.to(0);
      sy.to(0);
    };
    addEventListener("dragover", lean);
    addEventListener("drop", settle);
    return () => {
      sx.stop();
      sy.stop();
      removeEventListener("dragover", lean);
      removeEventListener("drop", settle);
    };
  }, [mounted]);

  if (!show && !mounted) return null;
  const filled = reading?.total ? (reading.done / reading.total) * LINES.length : 0;
  return (
    <div className="droplayer" data-show={show || undefined} data-wait={reading && !over ? "" : undefined}>
      <div ref={sheet} className="flex flex-col items-center">
        <div className="page grid h-[21rem] w-[16rem] content-start gap-[11px] p-7" aria-hidden="true">
          {LINES.map((width, i) => (
            <span key={i} className="h-[7px] overflow-hidden rounded-full bg-[#eceef2]" style={{ width: `${width}%` }}>
              <span
                className="block h-full rounded-full bg-[#0e1116] transition-transform duration-200 ease-out"
                style={{ transform: `translateX(${Math.min(0, (filled - i - 1) * 100)}%)` }}
              />
            </span>
          ))}
        </div>
        <p role="status" className="mt-7 max-w-[80vw] text-center text-heading font-semibold text-ink">
          {reading ? (
            <>
              <span className="block truncate">Reading {reading.name}</span>
              <span className="mt-1 block text-ui font-medium text-quiet tabular-nums">
                {reading.total ? `Page ${reading.done} of ${reading.total}` : "Opening the file"}
              </span>
            </>
          ) : (
            <>
              Drop it here
              <span className="mt-1 block text-ui font-medium text-quiet">It stays on this device</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
