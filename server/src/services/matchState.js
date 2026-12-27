import { applyBall, createMatchState } from '../game/scoring.js';
import { Ball } from '../models/Ball.js';

export function findLastBall(matchId) {
  return Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
}

// Rebuilds the current round by replaying its stored balls.
export async function loadMatchState(match) {
  const lastBall = await findLastBall(match._id);
  if (!lastBall) return { state: createMatchState(match, 1), lastSeq: 0, balls: [] };

  const balls = await Ball.find({ matchId: match._id, round: lastBall.round })
    .sort({ seq: 1 })
    .lean();

  return {
    state: balls.reduce(applyBall, createMatchState(match, lastBall.round)),
    lastSeq: balls.at(-1).seq,
    balls,
  };
}