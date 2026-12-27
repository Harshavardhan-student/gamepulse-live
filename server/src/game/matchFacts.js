import { formatOvers, runRate } from './scoring.js';

const LAST_BALLS = 12;

const best = (list, score) =>
  list.reduce((top, item) => (score(item) > score(top) ? item : top), list[0]);

const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);

function describeBall(ball) {
  const parts = [];
  if (ball.wicket) parts.push(`WICKET ${ball.wicket.batter} ${ball.wicket.kind}`);
  if (ball.extras) parts.push(`${ball.extras.runs} ${ball.extras.kind}`);
  if (parts.length === 0) parts.push(`${ball.batRuns} runs`);
  return `${ball.label} ${ball.bowler} to ${ball.striker}: ${parts.join(', ')}`;
}

function describeBatter(batter, innings) {
  const { name, runs, balls, fours, sixes, out } = batter;
  const isBatting = !out && [innings.striker, innings.nonStriker].includes(name);
  const status = out ? `out ${out}` : 'not out';
  if (balls === 0 && !out && !isBatting) return null;
  return `${name}: ${runs} runs, ${balls} balls, ${fours} fours, ${sixes} sixes, ${status}`;
}

function countOvers(balls) {
  const overs = new Map();
  for (const ball of balls) {
    const over = overs.get(ball.over) ?? { over: ball.over, bowler: ball.bowler, runs: 0, wickets: 0, balls: 0 };
    over.runs += ball.runs;
    if (ball.wicket) over.wickets += 1;
    if (ball.legal) over.balls += 1;
    overs.set(ball.over, over);
  }
  return [...overs.values()];
}

function describeOver({ over, bowler, runs, wickets, balls }, team) {
  const progress = balls < 6 ? ' (not complete)' : '';
  return `over ${over}: ${runs} runs, ${wickets} wickets, bowled by ${bowler} of ${team}${progress}`;
}

function describeInnings(innings, balls) {
  const { batters, bowlers } = innings;
  const topScorer = best(batters, (b) => b.runs);
  const topBowler = best(bowlers, (b) => b.wickets * 1000 - b.runs);
  const overs = countOvers(balls);

  return {
    innings: innings.number,
    batting: innings.battingTeam,
    bowling: innings.bowlingTeam,
    score: `${innings.runs}/${innings.wickets} in ${formatOvers(innings.legalBalls)} overs`,
    runRate: runRate(innings.runs, innings.legalBalls),
    totals: `${sum(batters, (b) => b.fours)} fours, ${sum(batters, (b) => b.sixes)} sixes, ${innings.extras} extras, ${balls.filter((b) => b.runs === 0).length} dot balls`,
    topScorer: `${topScorer.name}, ${topScorer.runs} runs`,
    bestBowler: `${topBowler.name}, ${topBowler.wickets} wickets for ${topBowler.runs} runs`,
    batters: batters.map((b) => describeBatter(b, innings)).filter(Boolean),
    yetToBat: batters.filter((b) => !describeBatter(b, innings)).map((b) => b.name),
    bowlers: bowlers
      .filter((b) => b.legalBalls > 0 || b.runs > 0)
      .map((b) => `${b.name}: ${formatOvers(b.legalBalls)} overs, ${b.runs} runs, ${b.wickets} wickets, economy ${runRate(b.runs, b.legalBalls)}`),
    fallOfWickets: balls
      .filter((b) => b.wicket)
      .map((b) => `${b.score.runs}/${b.score.wickets} at ${b.label}: ${b.wicket.batter} ${b.wicket.kind}, bowler ${b.bowler}`),
    ...(overs.length > 0 && {
      mostExpensiveOver: describeOver(best(overs, (o) => o.runs), innings.bowlingTeam),
    }),
    overs: overs.map((over) => describeOver(over, innings.bowlingTeam)),
  };
}

function describeSituation(state) {
  if (state.result) return `Match finished. ${state.result}`;
  const innings = state.innings.at(-1);
  if (innings.target === null) return `${innings.battingTeam} are batting first`;

  const needed = innings.target - innings.runs;
  const ballsLeft = state.oversPerInnings * 6 - innings.legalBalls;
  return `${innings.battingTeam} need ${needed} runs from ${ballsLeft} balls to win, target ${innings.target}, required run rate ${runRate(needed, ballsLeft)}`;
}

// Everything "Ask the match" may use. All sums are done here, never by the AI.
export function toMatchFacts(match, state, balls, previousResult) {
  const current = state.innings.at(-1);
  return {
    match: match.name,
    format: `${state.oversPerInnings} overs per innings`,
    situation: describeSituation(state),
    ...(!state.result && {
      onStrike: current.striker,
      nonStriker: current.nonStriker,
    }),
    innings: state.innings.map((innings) =>
      describeInnings(innings, balls.filter((ball) => ball.innings === innings.number)),
    ),
    [`last${LAST_BALLS}BallsOldestFirst`]: balls.slice(-LAST_BALLS).map(describeBall),
    previousMatchResult: previousResult ?? 'not known',
  };
}
