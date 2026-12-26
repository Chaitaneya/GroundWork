// Shared by the browser and the Worker.
export const FREE_LIMITS = {
  /** Per browser per day. Easy to dodge, which is fine: the next two aren't.
   *  A summary, a deck or a quiz counts as one question. */
  perBrowser: 2,
  /** Per network address per day. A whole college shares one, and so do many phones.
   *  It only has to stop one person from taking the day's share of everybody. */
  perNetwork: 40,
  /** For all visitors per day. Cloudflare's free allowance covers about 150 of the
   *  longest questions, more of the usual ones, or 110 quizzes. Groq's free plan
   *  adds about 40 on each of three models. */
  perDay: 240,
  questionChars: 600,
  /** About 3,500 tokens of page text. Groq allows 8,000 tokens a minute. */
  passageChars: 14_000,
  /** A summary reads more and writes less, so it costs about as much as a quiz. */
  summaryChars: 34_000,
  passages: 150,
  /** Cards or questions in one free set. */
  items: 10,
  answerTokens: 1200,
  itemTokens: 2400,
  /** Extra room for models that think before they write. Thinking counts too, so
   *  without this a long think leaves a blank answer. */
  thinkingTokens: 1600,
};
/** What the browser aims for, in tokens, so the Worker never has to refuse. */
export const FREE_BUDGET = { ask: 3000, cards: 3000, quiz: 3000, summary: 8000 };

/** What we keep daily totals of. The browser sends one of these words and nothing
 *  else: no name, no question, no file. */
export const COUNTED = [
  "pdf", // someone opened a PDF of their own
  "sample", // or the sample
  "ask", // an answer arrived, on a free question or on their own key
  "summary",
  "cards",
  "quiz",
  "failed", // it ended in an error message
  "limit", // they had to sign in, because the free ones were gone or a key had ended
  "signin",
  "anki",
  "quizlet",
] as const;
export type Counted = (typeof COUNTED)[number];
