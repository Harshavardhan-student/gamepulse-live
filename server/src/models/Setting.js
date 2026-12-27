import mongoose from 'mongoose';

// Values the server creates once and must remember after a restart.
const settingSchema = new mongoose.Schema({
  _id: String,
  value: { type: mongoose.Schema.Types.Mixed, required: true },
});

export const Setting = mongoose.model('Setting', settingSchema);
