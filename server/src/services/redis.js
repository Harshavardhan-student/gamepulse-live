import { createClient } from 'redis';
import { env } from '../config/env.js';

// Redis is only needed to run more than one server. Without REDIS_URL, or while
// Redis is down, every server keeps working on its own.

const COMMAND_TIMEOUT_MS = 1000;

const options = {
  url: env.redisUrl,
  disableOfflineQueue: true, // while Redis is down, fail at once instead of waiting
  pingInterval: 10_000,
  socket: { connectTimeout: 3000, reconnectStrategy: (tries) => Math.min(tries * 200, 2000) },
};

let client = null;

function connect() {
  const connection = createClient(options);
  let isDown = false;
  connection.on('error', (err) => {
    if (!isDown) console.warn('Redis is not reachable:', err.message);
    isDown = true;
  });
  connection.on('ready', () => {
    if (isDown) console.log('Redis is back');
    isDown = false;
  });
  return connection;
}

export function getRedis() {
  if (!env.redisUrl) return null;
  if (!client) {
    client = connect();
    client.connect().catch(() => {}); // it keeps trying, and "error" reports it
  }
  return client;
}

// Runs a small script inside Redis, where nothing can happen in between.
export async function runScript(script, keys, args) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Redis is too slow')), COMMAND_TIMEOUT_MS);
  });
  try {
    const options = { keys, arguments: args.map(String) };
    return await Promise.race([getRedis().eval(script, options), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Subscribing needs a connection of its own. Returns a function that closes it.
export function subscribe(channel, onMessage) {
  const subscriber = connect();
  subscriber
    .connect()
    .then(() => subscriber.subscribe(channel, onMessage))
    .catch((err) => console.error('Redis subscribe failed:', err.message));
  return () => subscriber.destroy();
}

export function closeRedis() {
  client?.destroy();
  client = null;
}
