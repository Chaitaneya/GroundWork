import { useEffect, useRef, useState } from "react";

/** Puts the newest question at the top of its panel, with the answer growing
 *  below. The last one gets enough room under it to scroll that far up. */
export function useNewestOnTop(question: string | number, isFirst: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = ref.current;
    const scroller = el?.closest<HTMLElement>(".panel-scroll");
    if (!el || !scroller) return;
    // On a phone the bottom of the panel is off screen, as padding.
    setRoom(scroller.clientHeight - parseFloat(getComputedStyle(scroller).paddingBottom) - 24);
    const frame = requestAnimationFrame(() => {
      const top = scroller.scrollTop + el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTo({ top: isFirst ? 0 : top - 4, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [question, isFirst]);
  return { ref, style: isFirst ? undefined : { minHeight: room } };
}
