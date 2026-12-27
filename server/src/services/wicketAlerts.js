import { generateVAPIDKeys, sendNotification } from 'web-push';
import { env } from '../config/env.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { Setting } from '../models/Setting.js';
import { matchEvents } from './matchEvents.js';

const KEYS_ID = 'pushKeys';
const SEND_AT_ONCE = 5;
const GONE = [404, 410]; // the phone has turned alerts off or removed the app

let keys = null;

// Push services use these keys to know the alerts really come from us. They are
// made once and stored, because new keys would break every phone's subscription.
export async function getPushKeys() {
  if (keys) return keys;
  await Setting.updateOne(
    { _id: KEYS_ID },
    { $setOnInsert: { value: generateVAPIDKeys() } },
    { upsert: true },
  );
  keys = (await Setting.findById(KEYS_ID).lean()).value;
  return keys;
}

export function toAlert(ball) {
  const { battingTeam, runs, wickets, overs } = ball.score;
  return {
    title: `WICKET! ${ball.wicket.batter} is out`,
    body: `${battingTeam} are ${runs}/${wickets} after ${overs} overs (${ball.wicket.kind}).`,
  };
}

// Sends an alert after each wicket. Returns a function that stops it.
export function startWicketAlerts(matchId, send = sendNotification) {
  let busy = null; // the alerts being sent now

  async function sendAlerts(ball) {
    const subscriptions = await PushSubscription.find({
      matchId,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (subscriptions.length === 0) return;

    const { publicKey, privateKey } = await getPushKeys();
    const isPublicSite = env.clientOrigin.startsWith('https://');
    const options = {
      vapidDetails: {
        subject: isPublicSite ? env.clientOrigin : 'https://example.com',
        publicKey,
        privateKey,
      },
      TTL: 60, // seconds: an old wicket is not news
      urgency: 'high',
      timeout: 5000,
    };
    const text = JSON.stringify(toAlert(ball));

    for (let i = 0; i < subscriptions.length; i += SEND_AT_ONCE) {
      const group = subscriptions.slice(i, i + SEND_AT_ONCE);
      await Promise.all(group.map((subscription) => sendOne(subscription, text, options)));
    }
  }

  async function sendOne(subscription, text, options) {
    try {
      await send({ endpoint: subscription.endpoint, keys: subscription.keys }, text, options);
    } catch (err) {
      if (GONE.includes(err.statusCode)) {
        await PushSubscription.deleteOne({ _id: subscription._id });
      } else {
        console.warn('Wicket alert not sent:', err.statusCode ?? err.message);
      }
    }
  }

  function onBall(ball) {
    if (ball.matchId !== matchId || !ball.wicket || busy) return;
    busy = sendAlerts(ball)
      .catch((err) => console.error('Wicket alerts failed:', err.message))
      .finally(() => { busy = null; });
  }

  matchEvents.on('ball', onBall);
  return async function stop() {
    matchEvents.off('ball', onBall);
    await busy;
  };
}
