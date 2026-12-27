import { hasOnlyKnownNumbers } from './grounding.js';

// Lines written with AI in advance and checked by hand. Our code fills in the
// names and score, so every ball gets a line at once, at no cost.
export const LINES = {
  dot: [
    '{bowler} to {batter}, no run.',
    'Dot ball. {bowler} keeps {batter} quiet.',
    'Nothing off that one for {batter}.',
    'Tidy from {bowler}, no run.',
    '{batter} cannot score off {bowler} there.',
  ],
  one: [
    '{batter} takes a single off {bowler}.',
    'Just the one for {batter}.',
    '{batter} gets off strike with a single.',
    'A single to {batter}, and {team} are {score}.',
  ],
  two: [
    '{batter} comes back for two off {bowler}.',
    'Two more for {team}, who are {score}.',
    'Good running from {batter}, and that is two.',
  ],
  three: [
    'Three runs! Great running by {batter}.',
    '{batter} picks up three off {bowler}.',
  ],
  four: [
    'FOUR! {batter} finds the boundary off {bowler}.',
    'Four runs to {batter}! {team} are {score}.',
    'That races away for four! {batter} beats the field.',
    '{bowler} is punished, {batter} takes four!',
  ],
  six: [
    'SIX! {batter} launches {bowler} all the way!',
    'That is huge from {batter}! Six more for {team}.',
    'Gone, all the way! {batter} hits {bowler} for six!',
    'Massive! {batter} clears the rope, and {team} are {score}.',
  ],
  bowled: [
    'Bowled! {bowler} gets {batter}. {team} are {score}.',
    'Timber! {batter} is bowled by {bowler}.',
    '{bowler} hits the stumps, and {batter} has to go!',
  ],
  caught: [
    'Caught! {batter} has to go, and {bowler} strikes.',
    'In the air and taken! {batter} is out. {team} are {score}.',
    '{bowler} gets the wicket! {batter} is caught.',
  ],
  lbw: [
    'LBW! {bowler} traps {batter}. {team} are {score}.',
    'Given! {batter} is out lbw to {bowler}.',
  ],
  runout: [
    'Run out! {batter} is short. {team} are {score}.',
    'Disaster for {team}, {batter} is run out!',
  ],
  wide: ['Wide from {bowler}. An extra for {team}.', '{bowler} strays, and that is a wide.'],
  noball: ['No-ball from {bowler}. A free run for {team}.', '{bowler} is called for a no-ball.'],
  bye: ['They sneak a bye. {team} are {score}.', 'A bye, with {batter} on strike.'],
  legbye: ['A leg bye, with {batter} on strike.', 'Leg bye. {team} move to {score}.'],
};

const RUN_KINDS = { 0: 'dot', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: 'six' };

export function ballKind(ball) {
  if (ball.wicket) return ball.wicket.kind.replace(' ', '');
  if (ball.extras) return ball.extras.kind;
  return RUN_KINDS[ball.batRuns];
}

// We store no shots, fielders or crowds, so the AI must not mention them.
const INVENTED_DETAILS =
  /\b(cover|mid-?(wicket|on|off)|long[- ]?(on|off|leg)|square|third man|fine leg|point|slips?|gully|keeper|fielders?|yorker|bouncer|googly|full toss|half[- ]?volley|drives?|drove|pulls?|pulled|hooks?|hooked|sweeps?|swept|flicks?|flicked|edges?|edged|nicks?|nicked|gaps?|chances?|dropped|credit|behind|another|again|the strike|smiles?|celebrates?|court|crowd|fans|stadium|stands|umpire|review|free hit|maiden|duck|milestone|record|debut|last ball)\b/i;

const MAX_LINE_LENGTH = 160;

export function isPlainLine(line) {
  return (
    typeof line === 'string' &&
    line.trim().length > 0 &&
    line.length <= MAX_LINE_LENGTH &&
    !line.includes('\n') &&
    !INVENTED_DETAILS.test(line)
  );
}

// Instant: it never waits for the AI or the database.
export function commentaryFor(ball) {
  const lines = LINES[ballKind(ball)];
  const line = lines[ball.seq % lines.length]; // take turns
  const values = {
    batter: ball.striker,
    bowler: ball.bowler,
    team: ball.score.battingTeam,
    score: `${ball.score.runs}/${ball.score.wickets}`,
  };
  return line.replace(/\{(\w+)\}/g, (_match, name) => values[name]);
}

const RUNS_TEXT = {
  dot: 'no run', one: '1 run', two: '2 runs', three: '3 runs', four: 'FOUR', six: 'SIX',
  wide: 'wide, 1 extra run', noball: 'no-ball, 1 extra run',
  bye: '1 bye', legbye: '1 leg bye',
};

// A run out is not the bowler's wicket, so the AI is not told who bowled.
function describeEvent(ball) {
  if (!ball.wicket) return `${ball.bowler} to ${ball.striker}: ${RUNS_TEXT[ballKind(ball)]}`;
  const { kind, batter } = ball.wicket;
  if (kind === 'run out') return `WICKET! ${batter} is run out`;
  return `WICKET! ${batter} is out, ${kind}. The bowler is ${ball.bowler}`;
}

// Everything the AI is told about one ball.
export function toBallFacts(ball) {
  const { score } = ball;
  return {
    event: describeEvent(ball),
    battingTeam: score.battingTeam,
    situation: score.target ? 'chasing the target' : 'batting first, no target yet',
    scoreNow: `${score.runs}/${score.wickets}`,
    ...(score.target && { target: score.target }),
    ...(score.target && !ball.result && { runsStillNeeded: score.target - score.runs }),
    ...(ball.inningsOver && { inningsOver: true }),
    ...(ball.result && { result: ball.result }),
  };
}

const WICKET_WORDS = /\b(out|bowled|caught|lbw|gone|wicket|departs|falls)\b/i;

export function isGroundedLine(line, ball) {
  if (!isPlainLine(line) || !hasOnlyKnownNumbers(line, toBallFacts(ball))) return false;
  if (!ball.score.target && /\b(chas(e|ing)|target)\b/i.test(line)) return false;
  if (!ball.wicket) return true;
  // A wicket must be described as one, with the right player.
  return WICKET_WORDS.test(line) && !/\bno run\b/i.test(line) && line.includes(ball.striker);
}
