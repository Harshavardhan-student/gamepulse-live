import { Router } from 'express';
import { BUCKETS, isOverLocked, nextOver, openRound } from '../game/predictions.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { Prediction, toPredictionView } from '../models/Prediction.js';
import { getLeaderboard } from '../services/leaderboard.js';
import { findLastBall } from '../services/matchState.js';
import { getNewestBall } from '../services/recentBalls.js';

// Mounted at /api/matches/:id, so req.match is already loaded.
export const predictionsRouter = Router();

const isBetween = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max;

async function getLastBall(matchId) {
  return getNewestBall(matchId) ?? (await findLastBall(matchId));
}

predictionsRouter.post('/predictions', requireAuth, async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  const { _id: matchId, oversPerInnings } = req.match;

  if (!isBetween(innings, 1, 2)) {
    throw new HttpError(400, 'innings must be 1 or 2');
  }
  if (!isBetween(over, 1, oversPerInnings)) {
    throw new HttpError(400, `over must be 1 to ${oversPerInnings}`);
  }
  if (!BUCKETS.includes(bucket)) {
    throw new HttpError(400, `bucket must be one of: ${BUCKETS.join(', ')}`);
  }

  // From the database, because this server's memory can be a moment behind
  // the server that is bowling.
  const lastBall = await findLastBall(matchId);
  if (isOverLocked({ innings, over }, lastBall)) {
    throw new HttpError(409, 'Predictions for this over are locked');
  }

  try {
    const prediction = await Prediction.create({
      matchId,
      round: openRound(lastBall),
      innings,
      over,
      bucket,
      userId: req.user._id,
    });
    res.status(201).json({ prediction: toPredictionView(prediction) });
  } catch (err) {
    if (err.code === 11000) {
      throw new HttpError(409, 'You have already predicted this over');
    }
    throw err;
  }
});

// The logged-in fan's latest predictions, and the over they can predict next.
predictionsRouter.get('/predictions', requireAuth, async (req, res) => {
  const { _id: matchId, oversPerInnings } = req.match;
  const [lastBall, predictions] = await Promise.all([
    getLastBall(matchId),
    Prediction.find({ matchId, userId: req.user._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  res.json({
    nextOver: nextOver(lastBall, oversPerInnings),
    predictions: predictions.map(toPredictionView),
  });
});

predictionsRouter.get('/leaderboard', async (req, res) => {
  res.json({ leaderboard: await getLeaderboard(req.match._id) });
});
