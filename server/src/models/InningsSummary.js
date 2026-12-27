import mongoose from 'mongoose';

const inningsSummarySchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  round: { type: Number, required: true },
  innings: { type: Number, required: true },
  title: { type: String, required: true },
  text: { type: String, required: true },
  highlights: { type: [String], required: true },
  writtenByAi: { type: Boolean, required: true },
  createdAt: { type: Date, default: Date.now, expires: '1d' }, // MongoDB deletes old ones
});

inningsSummarySchema.index({ matchId: 1, round: -1, innings: -1 }, { unique: true });

export const InningsSummary = mongoose.model('InningsSummary', inningsSummarySchema);

export function toSummaryView({ round, innings, title, text, highlights, writtenByAi }) {
  return { round, innings, title, text, highlights, writtenByAi };
}
