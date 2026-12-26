import { useRef, type MouseEvent, type PointerEvent } from "react";

/** Close a dialog when a press starts and ends outside it. Dragging out of a
 *  text box while selecting doesn't count. */
export function useBackdrop(onClose: () => void) {
  const outside = useRef(false);
  return {
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
      outside.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      if (outside.current && e.target === e.currentTarget) onClose();
    },
  };
}
