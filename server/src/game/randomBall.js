const WICKET_KINDS = ['caught', 'caught', 'bowled', 'lbw', 'run out'];

// [chance out of 100, outcome]. The chances add up to 100.
const OUTCOMES = [
  [33, { batRuns: 0 }],
  [32, { batRuns: 1 }],
  [8, { batRuns: 2 }],
  [1, { batRuns: 3 }],
  [11, { batRuns: 4 }],
  [5, { batRuns: 6 }],
  [5, { batRuns: 0, isWicket: true }],
  [2, { batRuns: 0, extras: { kind: 'wide', runs: 1 } }],
  [1, { batRuns: 0, extras: { kind: 'noball', runs: 1 } }],
  [1, { batRuns: 0, extras: { kind: 'bye', runs: 1 } }],
  [1, { batRuns: 0, extras: { kind: 'legbye', runs: 1 } }],
];

// `random` can be replaced in tests to get the same balls every time.
export function randomBall(striker, random = Math.random) {
  const { batRuns, extras = null, isWicket } = pickOutcome(random);

  let wicket = null;
  if (isWicket) {
    const kind = WICKET_KINDS[Math.floor(random() * WICKET_KINDS.length)];
    wicket = { kind, batter: striker };
  }

  return { batRuns, extras, wicket };
}

function pickOutcome(random) {
  let roll = random() * 100;
  for (const [chance, outcome] of OUTCOMES) {
    if (roll < chance) return outcome;
    roll -= chance;
  }
  return OUTCOMES[0][1];
}