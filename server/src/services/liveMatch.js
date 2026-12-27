import { applyBall, createMatchState } from '../game/scoring.js';
import { loadMatchState } from './matchState.js';
import { getAllRecentBalls } from './recentBalls.js';

// matchId -> { newest, result }. After each over every open app asks for the
// scorecard at the same moment, so work it out once and not once per fan.
const cache = new Map();

// The same as loadMatchState, but from memory when memory has the whole round.
export async function getLiveMatch(match) {
  const recent = getAllRecentBalls(match._id);
  const newest = recent.at(-1);
  if (!newest) return loadMatchState(match);

  const cached = cache.get(match._id);
  if (cached?.newest === newest) return cached.result;

  const hasWholeRound = recent[0].seq === 1 || recent[0].round < newest.round;
  if (!hasWholeRound) return loadMatchState(match);

  const balls = recent.filter((ball) => ball.round === newest.round);
  const state = balls.reduce(applyBall, createMatchState(match, newest.round));
  const result = { state, balls, lastSeq: newest.seq };
  cache.set(match._id, { newest, result });
  return result;
}
