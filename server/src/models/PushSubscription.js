import mongoose from 'mongoose';

// One phone or browser that wants wicket alerts.
const pushSubscriptionSchema = new mongoose.Schema({
  endpoint: { type: String, required: true, unique: true }, // where to send its alerts
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  matchId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true },
});

// MongoDB deletes each one by itself once expiresAt has passed.
pushSubscriptionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);
