const BALLS_PER_OVER = 6;
const MAX_WICKETS = 10;
const BOWLERS_PER_TEAM = 5;

function createInnings(teams, number, target) {
  const batting = teams[number - 1];
  const bowling = teams[2 - number];

  return {
    number,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    striker: batting.players[0],
    nonStriker: batting.players[1],
    batters: batting.players.map((name) => ({
      name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null,
    })),
    bowlers: bowling.players.slice(-BOWLERS_PER_TEAM).map((name) => ({
      name, legalBalls: 0, runs: 0, wickets: 0,
    })),
  };
}

export function createMatchState(match, round) {
  return {
    round,
    oversPerInnings: match.oversPerInnings,
    teams: match.teams,
    innings: [createInnings(match.teams, 1, null)],
    result: null,
  };
}

export function currentInnings(state) {
  return state.innings.at(-1);
}

// Where the next ball belongs, and who faces and bowls it.
export function nextDelivery(state) {
  const innings = currentInnings(state);
  const overIndex = Math.floor(innings.legalBalls / BALLS_PER_OVER);
  const ballInOver = (innings.legalBalls % BALLS_PER_OVER) + 1;

  return {
    innings: innings.number,
    over: overIndex + 1,
    label: `${overIndex}.${ballInOver}`,
    striker: innings.striker,
    nonStriker: innings.nonStriker,
    bowler: innings.bowlers[overIndex % BOWLERS_PER_TEAM].name,
  };
}

export function isLegal(extras) {
  return extras?.kind !== 'wide' && extras?.kind !== 'noball';
}

// Returns a new state with this ball added. The old state is not changed.
export function applyBall(previous, ball) {
  const state = structuredClone(previous);
  const innings = currentInnings(state);
  const batter = innings.batters.find((b) => b.name === ball.striker);
  const bowler = innings.bowlers.find((b) => b.name === ball.bowler);

  const { batRuns, extras, wicket } = ball;
  const legal = isLegal(extras);
  const extraRuns = extras?.runs ?? 0;

  innings.runs += batRuns + extraRuns;
  innings.extras += extraRuns;

  // A wide is not a ball faced. A no-ball is.
  if (extras?.kind !== 'wide') batter.balls += 1;
  batter.runs += batRuns;
  if (batRuns === 4) batter.fours += 1;
  if (batRuns === 6) batter.sixes += 1;

  // Byes and leg byes are not the bowler's fault.
  const chargedExtras = legal ? 0 : extraRuns;
  bowler.runs += batRuns + chargedExtras;

  if (legal) {
    innings.legalBalls += 1;
    bowler.legalBalls += 1;
  }

  if (wicket) {
    innings.wickets += 1;
    batter.out = wicket.kind;
    if (wicket.kind !== 'run out') bowler.wickets += 1;
    // The next player in the order comes in. There is none after the 10th wicket.
    innings.striker = innings.batters[innings.wickets + 1]?.name ?? null;
  }

  // One run of a wide or no-ball is a penalty that nobody ran.
  const runsRan = batRuns + (legal ? extraRuns : extraRuns - 1);
  if (runsRan % 2 === 1) swapStrike(innings);

  const overFinished = legal && innings.legalBalls % BALLS_PER_OVER === 0;
  if (overFinished) swapStrike(innings);

  if (isInningsOver(state, innings)) finishInnings(state, innings);
  return state;
}

function swapStrike(innings) {
  [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
}

function isInningsOver(state, innings) {
  return (
    innings.wickets === MAX_WICKETS ||
    innings.legalBalls === state.oversPerInnings * BALLS_PER_OVER ||
    (innings.target !== null && innings.runs >= innings.target)
  );
}

function finishInnings(state, innings) {
  if (innings.number === 1) {
    state.innings.push(createInnings(state.teams, 2, innings.runs + 1));
  } else {
    state.result = describeResult(innings);
  }
}

function describeResult(chase) {
  if (chase.runs >= chase.target) {
    return `${chase.battingTeam} won by ${plural(MAX_WICKETS - chase.wickets, 'wicket')}`;
  }
  const margin = chase.target - 1 - chase.runs;
  if (margin === 0) return 'Match tied';
  return `${chase.bowlingTeam} won by ${plural(margin, 'run')}`;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// 27 legal balls is "4.3": four overs and three balls.
export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

export function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Number(((runs * BALLS_PER_OVER) / legalBalls).toFixed(2));
}

export function summariseInnings(innings) {
  return {
    battingTeam: innings.battingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
    runRate: runRate(innings.runs, innings.legalBalls),
    target: innings.target,
  };
}

export function toScorecard(state) {
  return {
    round: state.round,
    result: state.result,
    innings: state.innings.map((innings) => ({
      number: innings.number,
      ...summariseInnings(innings),
      extras: innings.extras,
      striker: innings.striker,
      nonStriker: innings.nonStriker,
      batters: innings.batters,
      bowlers: innings.bowlers.map((bowler) => ({
        name: bowler.name,
        overs: formatOvers(bowler.legalBalls),
        runs: bowler.runs,
        wickets: bowler.wickets,
      })),
    })),
  };
}