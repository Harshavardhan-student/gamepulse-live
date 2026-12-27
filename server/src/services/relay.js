import { randomUUID } from 'node:crypto';
import { deliverBall } from './ballFeed.js';
import { matchEvents } from './matchEvents.js';
import { getRedis, subscribe } from './redis.js';

const CHANNEL = 'gamepulse:live';
const FROM_REDIS = true;

export const SERVER_ID = randomUUID();

// Shares live events with the other servers. Returns a function that stops it.
export function startRelay() {
  const publisher = getRedis();

  function publish(event) {
    // Our own fans already have it. The others read missed balls from the
    // database, so a failed publish only makes those a little late.
    publisher
      .publish(CHANNEL, JSON.stringify({ from: SERVER_ID, ...event }))
      .catch(() => {});
  }

  const onBowled = (ball) => publish({ ball });
  const onMessage = (matchId, message, source) => {
    if (source !== FROM_REDIS) publish({ matchId, message }); // never send it back
  };

  const unsubscribe = subscribe(CHANNEL, (text) => {
    const { from, ball, matchId, message } = JSON.parse(text);
    if (from === SERVER_ID) return;
    if (ball) deliverBall(ball);
    else matchEvents.emit('message', matchId, message, FROM_REDIS);
  });

  matchEvents.on('bowled', onBowled);
  matchEvents.on('message', onMessage);
  return function stop() {
    matchEvents.off('bowled', onBowled);
    matchEvents.off('message', onMessage);
    unsubscribe();
  };
}
