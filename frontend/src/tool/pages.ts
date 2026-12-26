// The public pages. The build turns each one into its own HTML file. The four
// tools share one screen and differ in what they say and what opens first.
// The guides answer one search each. Their text is in guides.tsx.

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
  /** Set on guides: the day someone last checked the facts. */
  checked?: string;
  /** Some people come for the steps, and the paper for a PDF can wait below them. */
  paperLast?: boolean;
  /** The picture people see when someone shares the link: public/og-….png */
  picture?: "summary" | "cards" | "quiz" | "anki";
}

export const PAGES: PageInfo[] = [
  {
    path: "/",
    title: "Chat With PDF Free, No Sign-Up | GroundWork",
    description: "Open a PDF and ask it anything. Each answer shows you the exact line it came from. Free, and your file stays on your device.",
    heading: "Ask your PDF anything",
    line: "You get the answer and the exact line it came from.",
    mode: "ask",
    tab: "Ask",
  },
  {
    path: "/pdf-summarizer",
    title: "AI PDF Summarizer, Free Without Login | GroundWork",
    description: "Summarize a PDF and check each point on the page it came from. Pick the pages you want. Free, no login, and your file stays on your device.",
    heading: "Summarize any PDF",
    line: "The main points, each linked to its page.",
    mode: "summary",
    tab: "Summary",
    picture: "summary",
  },
  {
    path: "/pdf-to-flashcards",
    title: "PDF to Flashcards Free, No Sign-Up | GroundWork",
    description: "Turn lecture notes or a chapter into flashcards. Each card links to its page in your PDF. Study here, or take them to Anki or Quizlet. Free.",
    heading: "Turn a PDF into flashcards",
    line: "Study them here, or take them to Anki.",
    mode: "cards",
    tab: "Flashcards",
    picture: "cards",
  },
  {
    path: "/pdf-to-quiz",
    title: "PDF to Quiz: Free MCQ Maker, No Sign-Up | GroundWork",
    description: "Make a multiple-choice quiz (MCQ) from a PDF and take it in your browser. Each answer shows the line in the PDF that settles it. Free, no sign-up.",
    heading: "Turn a PDF into a quiz",
    line: "Pick an answer and see the line that settles it.",
    mode: "quiz",
    tab: "Quiz",
    picture: "quiz",
  },
  {
    path: "/guides",
    title: "Guides: PDF to Anki, Quizlet and More | GroundWork",
    description: "Short answers: get a PDF into Anki or Quizlet, move NotebookLM cards, compare GroundWork with ChatPDF, and use your own AI key.",
    heading: "Guides",
    line: "Short answers to one question each.",
  },
  {
    path: "/pdf-to-anki",
    title: "PDF to Anki: Free Deck (.apkg), No Account | GroundWork",
    description: "Turn a PDF into an Anki deck that opens with a double-click. Each card shows the line and the page it came from. Free, with no account.",
    heading: "PDF to Anki",
    line: "Choose a PDF, get a deck. You don’t need an account.",
    mode: "cards",
    checked: "2026-12-27",
    picture: "anki",
  },
  {
    path: "/notebooklm-to-anki",
    title: "NotebookLM Flashcards to Anki, No Extension | GroundWork",
    description: "NotebookLM, now called Gemini Notebook, can save flashcards as a CSV file. How to open that in Anki, step by step, without an extension.",
    heading: "NotebookLM flashcards to Anki",
    line: "NotebookLM can save your cards as a file, so you don’t need an extension.",
    mode: "cards",
    checked: "2026-12-27",
    paperLast: true,
    picture: "anki",
  },
  {
    path: "/pdf-to-quizlet",
    title: "PDF to Quizlet: Make a Set for Free | GroundWork",
    description: "Turn a PDF into question and answer cards, copy them, and paste them into Quizlet’s import box. Free, and you don’t need an account here.",
    heading: "PDF to Quizlet",
    line: "Make the cards here, then paste them into Quizlet.",
    mode: "cards",
    checked: "2026-12-27",
    picture: "cards",
  },
  {
    path: "/chatpdf-alternative",
    title: "ChatPDF Alternative: Free, No Upload | GroundWork",
    description: "GroundWork and ChatPDF side by side: free limits, accounts, where your file goes, how you check an answer, and when ChatPDF is the better pick.",
    heading: "A free ChatPDF alternative",
    line: "Your file stays on your device, and each answer marks its line.",
    mode: "ask",
    checked: "2026-12-27",
  },
  {
    path: "/chat-with-pdf-own-api-key",
    title: "Chat With PDF Using Your Own API Key | GroundWork",
    description: "Use your own OpenRouter, Groq, Gemini, OpenAI, DeepSeek or Grok key to chat with a PDF. Nothing to install, and the key stays in your browser.",
    heading: "Use your own AI key with a PDF",
    line: "Nothing to install. The key stays in your browser.",
    mode: "ask",
    checked: "2026-12-27",
  },
  {
    path: "/privacy",
    title: "Privacy | GroundWork",
    description: "Your PDF stays on your device. What we send to AI companies, what our server counts, and what stays in your browser.",
    heading: "Privacy",
    line: "Your file stays on your device. The AI reads its text.",
  },
];

/** The four pages that share the first screen. */
export const TOOLS = PAGES.filter((p): p is PageInfo & { mode: Mode; tab: string } => p.tab !== undefined);
export const GUIDES = PAGES.filter((p) => p.checked !== undefined);
