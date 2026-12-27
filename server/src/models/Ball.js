import mongoose from 'mongoose';

const extrasSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['wide', 'noball', 'bye', 'legbye'] },
    runs: Number,
  },
  { _id: false },
);

const wicketSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['bowled', 'caught', 'lbw', 'run out'] },
    batter: String,
  },
  { _id: false },
);

// The score of the innings just after this ball.
const scoreSchema = new mongoose.Schema(
  {
    battingTeam: String,
    runs: Number,
    wickets: Number,
    overs: String,
    runRate: Number,
    target: { type: Number, default: null },
  },
  { _id: false },
);

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true }, // never resets, even when the match loops
  round: { type: Number, required: true }, // which loop of the match this is
  innings: { type: Number, required: true },
  over: { type: Number, required: true }, // 1 is the first over
  label: { type: String, required: true }, // "0.1" is the first ball
  striker: String,
  nonStriker: String,
  bowler: String,
  batRuns: { type: Number, required: true },
  extras: { type: extrasSchema, default: null },
  wicket: { type: wicketSchema, default: null },
  legal: { type: Boolean, required: true },
  runs: { type: Number, required: true }, // bat runs + extras
  score: { type: scoreSchema, required: true },
  inningsOver: { type: Boolean, default: false },
  result: { type: String, default: null },
  commentary: { type: String, default: null },
  bowledAt: { type: Date, default: Date.now },
});

// Two balls can never share a seq. This index also makes "since" queries fast.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, round: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);

// The one shape used by both the REST API and the WebSocket.
export function toBallMessage(ball) {
  const { _id, __v, ...fields } = ball;
  return { type: 'ball', ...fields };
}