// Shared by the browser and the Worker.
export const FREE_LIMITS = {
  /** Per browser per day. Easy to dodge, which is fine: the next two aren't. */
  perBrowser: 2,
  /** Per network address per day. Higher, because a college or office shares one. */
  perNetwork: 10,
  /** For all visitors per day. Groq's free plan allows 100 requests a model a day,
   *  but its 200,000 tokens a day run out first, at about 40 questions a model. */
  perDay: 80,
  questionChars: 600,
  /** About 3,500 tokens of page text. Groq allows 8,000 tokens a minute. */
  passageChars: 14_000,
  passages: 40,
  answerTokens: 900,
};
/** What the browser aims for, so the Worker never has to cut. */
export const FREE_BUDGET = 3000;
