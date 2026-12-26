/** A card on its way out of GroundWork, to Anki or to Quizlet. */
export interface OutCard {
  question: string;
  answer: string;
  /** The line that proves it, if we have it. */
  quote: string;
  /** Where that line is, such as "Cell biology.pdf, page 4". */
  source: string;
  /** Something that stays the same when you edit the card. Anki then updates its copy. */
  id?: string;
}

/** One card per line, with a tab in the middle. Quizlet's import box takes that. */
export function cardsAsText(cards: Pick<OutCard, "question" | "answer">[]): string {
  const cell = (s: string) => s.replace(/\s+/g, " ").trim();
  return cards.map((c) => `${cell(c.question)}\t${cell(c.answer)}`).join("\n");
}
