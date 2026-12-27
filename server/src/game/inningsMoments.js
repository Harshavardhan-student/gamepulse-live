import { isPlainLine } from './commentary.js';
import { hasOnlyKnownNumbers, wordsToDigits } from './grounding.js';
import { formatOvers } from './scoring.js';

export const HIGHLIGHTS = 3;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function groupOvers(balls) {
  const overs = new Map();
  for (const ball of balls) {
    const over = overs.get(ball.over) ?? { over: ball.over, bowler: ball.bowler, runs: 0, wickets: 0, legal: 0 };
    over.runs += ball.runs;
    over.wickets += ball.wicket ? 1 : 0;
    over.legal += ball.legal ? 1 : 0;
    overs.set(ball.over, over);
  }
  return [...overs.values()];
}

function describeBatter({ name, runs, balls, fours, sixes, out }) {
  return `${name} made ${plural(runs, 'run')} from ${plural(balls, 'ball')}, with ${plural(fours, 'four')} and ${sixes} ${sixes === 1 ? 'six' : 'sixes'}${out ? '' : ', not out'}.`;
}

// Facts worth telling about one innings, the best first. There are always at
// least 3. Code does all the counting, so the AI only has to choose and rewrite.
export function findMoments(innings, balls) {
  const overs = groupOvers(balls);
  const [topBatter, nextBatter] = innings.batters.toSorted((a, b) => b.runs - a.runs || a.balls - b.balls);
  const [topBowler] = innings.bowlers.toSorted((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  const [bigOver] = overs.toSorted((a, b) => b.runs - a.runs);
  const [wicketOver] = overs.toSorted((a, b) => b.wickets - a.wickets);
  const [tightOver] = overs.filter((over) => over.legal === 6).toSorted((a, b) => a.runs - b.runs);
  const count = (key) => innings.batters.reduce((total, batter) => total + batter[key], 0);

  return [
    describeBatter(topBatter),
    topBowler.wickets > 0 &&
      `${topBowler.name} took ${plural(topBowler.wickets, 'wicket')} for ${plural(topBowler.runs, 'run')}.`,
    `Over ${bigOver.over}, bowled by ${bigOver.bowler}, went for ${plural(bigOver.runs, 'run')}.`,
    wicketOver.wickets > 1 &&
      `${plural(wicketOver.wickets, 'wicket')} fell in over ${wicketOver.over}, bowled by ${wicketOver.bowler}.`,
    `${innings.battingTeam} hit ${plural(count('fours'), 'four')} and ${count('sixes')} ${count('sixes') === 1 ? 'six' : 'sixes'}.`,
    nextBatter.runs > 0 && describeBatter(nextBatter),
    tightOver && `Over ${tightOver.over}, bowled by ${tightOver.bowler}, cost ${tightOver.runs === 0 ? 'no runs' : `only ${plural(tightOver.runs, 'run')}`}.`,
  ].filter(Boolean);
}

// The state is from just after the innings ended.
export function describeEnd(state, innings) {
  const overs = formatOvers(innings.legalBalls).replace('.0', ''); // "10 overs", as people say it
  const score = `${innings.runs}/${innings.wickets} in ${overs} overs`;
  if (innings.number === 2) {
    return { title: state.result, story: `${innings.battingTeam} finished on ${score}. ${state.result}.` };
  }
  return {
    title: `${innings.battingTeam} ${innings.runs}/${innings.wickets}`,
    story: `${innings.battingTeam} finished on ${score}. ${innings.bowlingTeam} need ${plural(innings.runs + 1, 'run')} to win.`,
  };
}

// Every number and every name must come from the fact the text is about.
function isGrounded(text, fact, names) {
  return (
    isPlainLine(text) &&
    hasOnlyKnownNumbers(text, fact) &&
    names.every((name) => !text.includes(name) || fact.includes(name))
  );
}

// Checks what the AI wrote. Returns { text, highlights }, or null if any of it is wrong.
export function checkSummary(reply, { story, result, moments, names }) {
  if (typeof reply?.text !== 'string' || !Array.isArray(reply.highlights)) return null;
  const text = wordsToDigits(reply.text).trim();
  const highlights = reply.highlights.map((item) => ({
    moment: item.moment,
    text: wordsToDigits(String(item.text)).trim(),
  }));

  if (!isGrounded(text, story, names)) return null;
  // Only the exact result is allowed, so the AI can never name the wrong winner.
  if (result ? !text.includes(result) : /\b(won|wins|winners?|victory|beat)\b/i.test(text)) return null;

  if (highlights.length !== HIGHLIGHTS) return null;
  if (new Set(highlights.map((item) => item.moment)).size !== HIGHLIGHTS) return null;
  const areGrounded = highlights.every(
    ({ moment, text: line }) => moments[moment - 1] && isGrounded(line, moments[moment - 1], names),
  );
  if (!areGrounded) return null;
  return { text, highlights: highlights.map((item) => item.text) };
}
