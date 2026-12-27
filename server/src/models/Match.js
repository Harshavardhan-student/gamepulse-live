import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    players: { type: [String], required: true },
  },
  { _id: false },
);

const matchSchema = new mongoose.Schema({
  _id: String,  
  name: { type: String, required: true },
  oversPerInnings: { type: Number, required: true },
  teams: { type: [teamSchema], required: true },
});

export const Match = mongoose.model('Match', matchSchema);