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

const SMALL_NUMBERS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// "a six" and "4 fours" are cricket words, not numbers.
const SMALL_NUMBER_WORD = new RegExp(`(?<!\\b(?:an?|one|the|\\d+) )\\b(${SMALL_NUMBERS.join('|')})\\b`, 'gi');

// "eleven runs" becomes "11 runs", so that the check above can see it.
export function wordsToDigits(text) {
  return text.replace(SMALL_NUMBER_WORD, (word) => String(SMALL_NUMBERS.indexOf(word.toLowerCase()) + 2));
}
