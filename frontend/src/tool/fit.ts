/** A question box grows with its text, up to about six lines. */
export function fitToText(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  // Behind a closed tab it measures nothing, and one line is right until it opens.
  if (el.scrollHeight) el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
}
