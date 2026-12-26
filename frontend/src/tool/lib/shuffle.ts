/** A new list in a random order. */
export function shuffle<T>(list: readonly T[], random = Math.random): T[] {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/** Answers to pick from, in a random order. "All of the above" stays last. */
export function shuffleAnswers<T>(answers: readonly T[], text: (a: T) => string, random = Math.random): T[] {
  const last = answers.filter((a) => /\bof the above\b|^(all|none|both) of (these|them)\b/i.test(text(a)));
  return [...shuffle(answers.filter((a) => !last.includes(a)), random), ...last];
}
