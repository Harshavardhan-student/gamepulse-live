// Checks that text written by the AI contains only numbers we gave it.

const NUMBER = /\d+(?:\.\d+)?/g;
const BIG_NUMBER_WORDS =
  /\b(thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|century|centuries)\b/i;

export function hasOnlyKnownNumbers(text, facts) {
  // Numbers in words are harder to check, so the AI must use digits.
  if (BIG_NUMBER_WORDS.test(text)) return false;
  const known = new Set(JSON.stringify(facts).match(NUMBER));
  return (text.match(NUMBER) ?? []).every((number) => known.has(number));
}
