import { BUCKETS, bucketFor, endsOver, isOverFinished, pointsFor } from '../game/predictions.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { getLeaderboard } from './leaderboard.js';
import { findLastBall } from './matchState.js';
import { matchEvents } from './matchEvents.js';

// Scores every open prediction whose over has finished. Only open ones are
// touched, so running this twice is safe.
export async function settlePredictions(matchId) {
  const lastBall = await findLastBall(matchId);
  if (!lastBall) return [];

  const openOvers = await Prediction.aggregate([
    { $match: { matchId, status: 'open' } },
    { $group: { _id: { round: '$round', innings: '$innings', over: '$over' } } },
  ]);

  const results = [];
  for (const { _id: place } of openOvers) {
    if (isOverFinished(place, lastBall)) results.push(await settleOver(matchId, place));
  }
  return results;
}

async function settleOver(matchId, place) {
  const open = { matchId, ...place, status: 'open' };
  const balls = await Ball.find({ matchId, ...place }).lean();

  if (balls.length === 0) {
    await Prediction.updateMany(open, { status: 'void' });
    return { ...place, runs: null, bucket: null };
  }

  const runs = balls.reduce((total, ball) => total + ball.runs, 0);
  await Prediction.bulkWrite(
    BUCKETS.map((bucket) => ({
      updateMany: {
        filter: { ...open, bucket },
        update: { status: 'scored', overRuns: runs, points: pointsFor(bucket, runs) },
      },
    })),
  );
  return { ...place, runs, bucket: bucketFor(runs) };
}

// Scores predictions after every over. Returns a function that stops it.
export function startPredictionScoring(matchId) {
  let queue = Promise.resolve();

  async function settleAndAnnounce() {
    const results = await settlePredictions(matchId);
    if (results.length === 0) return;
    const leaderboard = await getLeaderboard(matchId, 10);
    matchEvents.emit('message', matchId, { type: 'leaderboard', results, leaderboard });
  }

  function settle() {
    queue = queue
      .then(settleAndAnnounce)
      .catch((err) => console.error('Scoring predictions failed:', err.message));
  }

  function onBall(ball) {
    if (ball.matchId === matchId && endsOver(ball)) settle();
  }

  matchEvents.on('ball', onBall);
  settle(); // finish anything left over from before a restart

  return async function stop() {
    matchEvents.off('ball', onBall);
    await queue;
  };
}
