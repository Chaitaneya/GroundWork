import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { BESIDE } from "./lib/layout";
import { nearest, project, SpeedTracker, Spring, TOSS, within } from "./lib/spring";

export type Stop = "peek" | "half" | "full";

export interface PanelHandle {
  show: (stop: Stop) => void;
  /** Brings a lowered panel back to where it was. */
  raise: () => void;
  at: () => Stop;
  /** Where the panel's top edge will rest, or null when it sits beside the page. */
  edge: () => number | null;
}

interface Props {
  ref?: Ref<PanelHandle>;
  label: string;
  /** What the panel covers on a phone. */
  under?: string;
  tabs: ReactNode;
  foot: ReactNode;
  children: ReactNode;
}

const SLOP = 6; // how far a finger moves before a tap turns into a drag
const FLICK = 220; // px a second. Slower than this, you're placing it, not flicking it

/** The answers. Beside the document on wide screens. On a phone it is a sheet
 *  over the document: drag it, flick it, or catch it while it moves. */
export default function Panel({ ref, label, under = "PDF", tabs, foot, children }: Props) {
  const box = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const control = useRef<PanelHandle & { toggle: () => void }>(null);

  useEffect(() => {
    const panel = box.current!;
    const grip = head.current!;
    const footer = base.current!;
    const wide = matchMedia(BESIDE);
    let stop: Stop = "peek";
    let before: Stop = "half"; // where it was before it went down

    const stops = (): Record<Stop, number> => {
      const height = panel.offsetHeight;
      const peek = grip.offsetHeight + footer.offsetHeight;
      return { full: 0, half: Math.max(0, height - Math.max(height * 0.58, peek + 160)), peek: Math.max(0, height - peek) };
    };
    const spring = new Spring(0, (y) => {
      // Two transforms and no layout, so it keeps up with a finger.
      panel.style.transform = `translate3d(0, ${y}px, 0)`;
      footer.style.transform = `translate3d(0, ${-y}px, 0)`;
    });
    const rest = () => panel.style.setProperty("--hidden", `${stops()[stop]}px`);
    const go = (next: Stop, velocity?: number) => {
      if (stop !== "peek") before = stop;
      stop = next;
      panel.dataset.stop = next;
      if (wide.matches) return;
      spring.to(stops()[next], { velocity, feel: velocity ? TOSS : undefined, onRest: rest });
      if (next !== "peek") rest();
    };

    const layout = () => {
      if (!wide.matches) {
        spring.set(stops()[stop]);
        rest();
      } else {
        spring.stop();
        panel.style.transform = footer.style.transform = "";
        panel.style.removeProperty("--hidden");
      }
    };
    layout();
    const sizes = new ResizeObserver(layout);
    sizes.observe(panel);
    sizes.observe(footer);

    control.current = {
      show: (next) => go(next),
      raise: () => stop === "peek" && go(before),
      at: () => stop,
      edge: () => (!wide.matches ? innerHeight - panel.offsetHeight + stops()[stop] : null),
      toggle: () => go(stop === "peek" ? "half" : stop === "half" ? "full" : "peek"),
    };

    // --- the finger ---
    let drag: { id: number; from: number; y: number; moving: boolean } | null = null;
    let speed = new SpeedTracker();
    let swallowClick = false;

    const down = (e: PointerEvent) => {
      if (wide.matches || !e.isPrimary) return;
      drag = { id: e.pointerId, from: e.clientY, y: spring.value, moving: false };
      speed = new SpeedTracker();
      speed.add(e.clientY, e.timeStamp);
      swallowClick = false;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      speed.add(e.clientY, e.timeStamp);
      if (!drag.moving) {
        if (Math.abs(e.clientY - drag.from) < SLOP) return;
        // Start from where the sheet is now, even halfway through a spring.
        Object.assign(drag, { moving: true, from: e.clientY, y: spring.value });
        grip.setPointerCapture(e.pointerId);
        swallowClick = true;
      }
      spring.set(within(drag.y + e.clientY - drag.from, 0, stops().peek, panel.offsetHeight));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      const { moving } = drag;
      drag = null;
      if (!moving) return;
      speed.add(e.clientY, e.timeStamp);
      // Land where the flick was heading, not where the finger let go.
      const all = stops();
      const places = Object.values(all);
      const v = speed.speed;
      let goal = nearest(spring.value + project(v, 0.996), places);
      // A flick never lands behind where it started, however short it was.
      if (Math.abs(v) > FLICK && (goal - spring.value) * v < 0) {
        goal = nearest(spring.value, places.filter((y) => (y - spring.value) * v > 0).concat(v < 0 ? all.full : all.peek));
      }
      go((Object.keys(all) as Stop[]).find((k) => all[k] === goal)!, v);
    };
    const click = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Typing needs room for the answer above the box.
    const typing = (e: FocusEvent) => {
      if (stop === "peek" && (e.target as HTMLElement).matches("textarea, input")) go("half");
    };

    grip.addEventListener("pointerdown", down);
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
    grip.addEventListener("click", click, true);
    footer.addEventListener("focusin", typing);
    wide.addEventListener("change", layout);
    return () => {
      spring.stop();
      sizes.disconnect();
      wide.removeEventListener("change", layout);
      grip.removeEventListener("pointerdown", down);
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      grip.removeEventListener("click", click, true);
      footer.removeEventListener("focusin", typing);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    show: (stop) => control.current?.show(stop),
    raise: () => control.current?.raise(),
    at: () => control.current?.at() ?? "half",
    edge: () => control.current?.edge() ?? null,
  }));

  return (
    <aside ref={box} className="panel" data-stop="peek" aria-label={label}>
      <div ref={head} className="panel-head shrink-0 px-4 pb-2 beside:px-5 beside:pt-3 beside:pb-2">
        <div className="relative flex h-9 justify-center beside:hidden">
          <button type="button" onClick={() => control.current?.toggle()} className="flex h-6 w-24 items-center justify-center" aria-label="Show more or less">
            <span className="h-[5px] w-9 rounded-full bg-quiet/40" />
          </button>
          <button type="button" onClick={() => (box.current?.dataset.stop === "peek" ? control.current?.raise() : control.current?.show("peek"))} className="panel-down">
            <span>Show {under}</span>
            <span>Hide {under}</span>
          </button>
        </div>
        {tabs}
      </div>
      <div className="panel-scroll">{children}</div>
      <div ref={base} className="panel-foot shrink-0">
        {foot}
      </div>
    </aside>
  );
}
