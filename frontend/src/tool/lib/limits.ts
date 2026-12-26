// Shared by the browser and the Worker.
export const FREE_LIMITS = {
  /** Per browser per day. Easy to dodge, which is fine: the next two aren't. */
  perBrowser: 2,
  /** Per network address per day. Higher, because a college or office shares one. */
  perNetwork: 10,
  /** For all visitors per day. Cloudflare's free allowance covers about 150 of the
   *  longest questions, more of the usual ones. Groq's free plan adds about 40 on
   *  each of three models. */
  perDay: 240,
  questionChars: 600,
  /** About 3,500 tokens of page text. Groq allows 8,000 tokens a minute. */
  passageChars: 14_000,
  passages: 40,
  answerTokens: 1200,
  /** Extra room for models that think before they write. Thinking counts too, so
   *  without this a long think leaves a blank answer. */
  thinkingTokens: 1600,
};
/** What the browser aims for, so the Worker never has to cut. */
export const FREE_BUDGET = 3000;
