import { Prediction } from '../models/Prediction.js';

// Points are always added up from the predictions, so they can never
// be counted twice or drift out of step.
export async function getLeaderboard(matchId, limit = 100) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: { $ne: 'void' } } },
    {
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        predictions: { $sum: 1 },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, correct: -1, _id: 1 } },
    { $limit: limit },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
  ]);

  return rows.map((row) => ({
    // Fans with equal points share a rank.
    rank: rows.findIndex((other) => other.points === row.points) + 1,
    userId: row._id.toString(),
    name: row.user[0]?.name ?? 'Former fan',
    points: row.points,
    predictions: row.predictions,
    correct: row.correct,
  }));
}
