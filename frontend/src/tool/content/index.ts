import { keys, library, privacy } from "./guides";
import { home } from "./home";
import { flashcards, quiz, summarizer } from "./tools";
import type { PageInfo } from "./types";

/** The public pages. The build turns each one into its own HTML file. */
export const PAGES: PageInfo[] = [home, summarizer, flashcards, quiz, keys, library, privacy];
export type { AskItem, DemoCard, DemoQuestion, Mode, PageInfo } from "./types";
