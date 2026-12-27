import { Ball } from '../models/Ball.js';
import { findLastBall } from './matchState.js';

const KEEP_BALLS = 5000; // about 3.5 hours of play
const CLEANUP_EVERY_MS = 10 * 60 * 1000;

export async function deleteOldBalls(matchId, keep = KEEP_BALLS) {
  const lastBall = await findLastBall(matchId);
  if (!lastBall) return;
  await Ball.deleteMany({ matchId, seq: { $lte: lastBall.seq - keep } });
}

// Returns a function that stops the cleanup.
export function startCleanup(matchId) {
  const run = () =>
    deleteOldBalls(matchId).catch((err) => console.error('Cleanup failed:', err.message));

  run();
  const timer = setInterval(run, CLEANUP_EVERY_MS);
  return () => clearInterval(timer);
}
