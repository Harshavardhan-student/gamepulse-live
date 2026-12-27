import { Ball, toBallMessage } from '../models/Ball.js';
import { matchEvents } from './matchEvents.js';
import { getNewestBall } from './recentBalls.js';

// Balls can come from this server or from another one, so they may arrive late,
// twice or not at all. This makes sure "ball" events are always 1, 2, 3...
// Every ball is stored before it is announced, so the database fills any gap.

const readAgain = new Map(); // matchId -> true if a ball came while we were reading

export function deliverBall(ball) {
  const { matchId, seq } = ball;
  const newest = getNewestBall(matchId);

  if (!readAgain.has(matchId)) {
    if (!newest || seq === newest.seq + 1) return matchEvents.emit('ball', ball);
    if (seq <= newest.seq) return; // we already have it
  }
  catchUp(matchId);
}

// Reads the balls we do not have yet from the database.
export async function catchUp(matchId) {
  if (readAgain.has(matchId)) {
    readAgain.set(matchId, true);
    return;
  }
  try {
    do {
      readAgain.set(matchId, false);
      const since = getNewestBall(matchId)?.seq ?? 0;
      const balls = await Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
      for (const ball of balls) matchEvents.emit('ball', toBallMessage(ball));
    } while (readAgain.get(matchId));
  } catch (err) {
    console.error('Could not read missed balls:', err.message); // the next ball tries again
  } finally {
    readAgain.delete(matchId);
  }
}
