import mongoose from 'mongoose';
import { BUCKETS } from '../game/predictions.js';

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    round: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    bucket: { type: String, enum: BUCKETS, required: true },
    // "void" means the over was never bowled, for example after an all out.
    status: { type: String, enum: ['open', 'scored', 'void'], default: 'open' },
    overRuns: { type: Number, default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// One prediction per fan per over, enforced by the database.
predictionSchema.index(
  { matchId: 1, round: 1, innings: 1, over: 1, userId: 1 },
  { unique: true },
);
predictionSchema.index({ matchId: 1, status: 1 });
predictionSchema.index({ userId: 1, matchId: 1, createdAt: -1 });

export const Prediction = mongoose.model('Prediction', predictionSchema);

export function toPredictionView(prediction) {
  const { round, innings, over, bucket, status, overRuns, points } = prediction;
  return { id: prediction._id.toString(), round, innings, over, bucket, status, overRuns, points };
}
