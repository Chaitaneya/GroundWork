// The public pages. The build turns each one into its own HTML file. The four
// tools share one screen and differ in what they say and what opens first.

export type Mode = "ask" | "summary" | "cards" | "quiz";

export interface PageInfo {
  path: string;
  /** Shown in search results. Titles stay under 60 characters, descriptions under 155. */
  title: string;
  description: string;
  heading: string;
  /** One sentence under the heading. */
  line: string;
  /** The tool this page opens. */
  mode?: Mode;
  /** Its name on the tab. */
  tab?: string;
}

export const PAGES: PageInfo[] = [
  {
    path: "/",
    title: "Chat With a PDF Free, No Sign-Up | GroundWork",
    description: "Open a PDF and ask it anything. Each answer shows you the exact line it came from. Free, and your file stays on your device.",
    heading: "Ask your PDF anything",
    line: "You get the answer and the exact line it came from.",
    mode: "ask",
    tab: "Ask",
  },
  {
    path: "/pdf-summarizer",
    title: "Free PDF Summarizer With Page Links | GroundWork",
    description: "Summarize a PDF and check each point on the page it came from. Pick the pages you want. Free, and your file stays on your device.",
    heading: "Summarize any PDF",
    line: "The main points, each linked to its page.",
    mode: "summary",
    tab: "Summary",
  },
  {
    path: "/pdf-to-flashcards",
    title: "PDF to Flashcards Free, With Anki Export | GroundWork",
    description: "Turn lecture notes or a textbook chapter into flashcards. Each card links to its page in your PDF. Study here or export to Anki. Free.",
    heading: "Turn a PDF into flashcards",
    line: "Study them here, or take them to Anki.",
    mode: "cards",
    tab: "Flashcards",
  },
  {
    path: "/pdf-to-quiz",
    title: "PDF to Quiz: Free Multiple-Choice Maker | GroundWork",
    description: "Make a multiple-choice quiz from a PDF and take it in your browser. After each answer you see the line in the PDF that settles it. Free.",
    heading: "Turn a PDF into a quiz",
    line: "Pick an answer and see the line that settles it.",
    mode: "quiz",
    tab: "Quiz",
  },
  {
    path: "/privacy",
    title: "Privacy | GroundWork",
    description: "Your PDF stays on your device. What we send to AI companies, what our server counts, and what stays in your browser.",
    heading: "Privacy",
    line: "Your file stays on your device. The AI reads its text.",
  },
];
