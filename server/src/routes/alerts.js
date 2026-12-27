import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { getPushKeys } from '../services/wicketAlerts.js';

// The demo match never ends, so alerts stop by themselves.
const ALERTS_LAST_MS = 30 * 60 * 1000;
const MAX_DEVICES = 5;

// Our server sends requests to these addresses, so only accept the real push
// services of Google, Mozilla, Apple and Microsoft. Never any address a user sends.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|(.+\.)?push\.services\.mozilla\.com|(.+\.)?push\.apple\.com|(.+\.)?notify\.windows\.com)$/;

// Mounted at /api/matches/:id, so req.match is already loaded.
export const alertsRouter = Router();

function isPushAddress(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return protocol === 'https:' && port === '' && PUSH_HOSTS.test(hostname);
}

const isKey = (value) => typeof value === 'string' && /^[\w-]{16,200}={0,2}$/.test(value);

alertsRouter.get('/alerts/key', async (req, res) => {
  res.json({ publicKey: (await getPushKeys()).publicKey });
});

// Turns wicket alerts on for this phone, or starts its 30 minutes again.
alertsRouter.post('/alerts', requireAuth, async (req, res) => {
  const { endpoint, keys } = req.body?.subscription ?? {};
  if (!isPushAddress(endpoint) || !isKey(keys?.p256dh) || !isKey(keys?.auth)) {
    throw new HttpError(400, 'This is not a valid push subscription');
  }

  const userId = req.user._id;
  const devices = await PushSubscription.countDocuments({ userId, endpoint: { $ne: endpoint } });
  if (devices >= MAX_DEVICES) {
    throw new HttpError(409, `Alerts are already on for ${MAX_DEVICES} devices`);
  }

  const expiresAt = new Date(Date.now() + ALERTS_LAST_MS);
  await PushSubscription.updateOne(
    { endpoint },
    { keys: { p256dh: keys.p256dh, auth: keys.auth }, matchId: req.match._id, userId, expiresAt },
    { upsert: true },
  );
  res.status(201).json({ expiresAt });
});

alertsRouter.delete('/alerts', requireAuth, async (req, res) => {
  const { endpoint } = req.body ?? {};
  if (typeof endpoint !== 'string') throw new HttpError(400, 'endpoint is required');
  await PushSubscription.deleteOne({ endpoint, userId: req.user._id });
  res.json({ ok: true });
});
