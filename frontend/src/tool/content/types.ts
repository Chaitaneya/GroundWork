import type { ReactNode } from "react";

export type Mode = "ask" | "summary" | "cards" | "quiz";

/** A question about the page, answered the way a PDF would be. The answer
 *  uses the same [[p3|exact words]] markers an AI writes, and a test checks
 *  that each quote is on the page it names. */
export interface AskItem {
  q: string;
  a: string;
}

export interface DemoCard {
  question: string;
  answer: string;
  page: number;
  quote: string;
}
export interface DemoQuestion {
  question: string;
  options: string[];
  correct: number;
  page: number;
  quote: string;
}

export interface PageInfo {
  path: string;
  /** Shown in search results. Keep titles under 60 characters and descriptions under 155. */
  title: string;
  description: string;
  /** Name in the footer. */
  menu: string;
  /** The tool this page opens. Pages without one are for reading. */
  mode?: Mode;
  sheets: ReactNode;
  asks?: AskItem[];
  summary?: string;
  cards?: DemoCard[];
  quiz?: DemoQuestion[];
}
