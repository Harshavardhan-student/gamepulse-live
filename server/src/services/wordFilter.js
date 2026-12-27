// A small, fast check for obvious abuse in English and romanised Hindi.
// It runs before the AI, and it still protects the chat if the AI is down.
const BLOCKED_WORDS = [
  'fuck', 'fucker', 'fucking', 'motherfucker', 'bitch', 'bastard', 'asshole',
  'cunt', 'dickhead', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'kys',
  'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'chutiya', 'chutiye', 'gandu',
  'bhosdike', 'bhosadike', 'randi', 'harami', 'haramkhor', 'kutte', 'kamina', 'kamine',
];

const LOOKALIKES = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

// "Fuuu" and "fu" become the same, so stretched words are still caught.
const squeeze = (word) => word.replace(/(.)\1+/g, '$1');

const blocked = new Set(BLOCKED_WORDS.map(squeeze));

export function hasBlockedWord(text) {
  const plain = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b-\u200f]/g, '') // accents and invisible characters
    .toLowerCase()
    .replace(/[013457@$!]/g, (char) => LOOKALIKES[char]);

  // Join single letters, so "f u c k" is read as one word.
  const joined = plain.replace(/\b(?:[a-z][\s.*_-]+){2,}[a-z]\b/g, (letters) =>
    letters.replace(/[^a-z]/g, ''),
  );

  return [plain, joined].some((version) =>
    version.split(/[^a-z]+/).some((word) => blocked.has(squeeze(word))),
  );
}
