import { randomUUID } from 'node:crypto';
import { getRedis, runScript } from './redis.js';

const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

// userId -> times of that fan's messages in the last 10 seconds
const recentTimes = new Map();

export function clearChatLimits() {
  recentTimes.clear();
}

// The same rule as countMessage, but the times are kept in Redis.
const COUNT_IN_REDIS = `
  local time = redis.call('time')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)
  local window = tonumber(ARGV[1])
  redis.call('zremrangebyscore', KEYS[1], '-inf', now - window)
  if redis.call('zcard', KEYS[1]) >= tonumber(ARGV[2]) then
    local oldest = redis.call('zrange', KEYS[1], 0, 0, 'withscores')
    return math.ceil((oldest[2] + window - now) / 1000)
  end
  redis.call('zadd', KEYS[1], now, ARGV[3])
  redis.call('pexpire', KEYS[1], window)
  return 0`;

// Counts together with the other servers, so a fan cannot get around the
// limit by switching. If Redis is down, this server counts on its own.
export async function countSharedMessage(userId) {
  if (!getRedis()) return countMessage(userId);
  try {
    const key = `gamepulse:chat-limit:${userId}`;
    return await runScript(COUNT_IN_REDIS, [key], [WINDOW_MS, MAX_MESSAGES, randomUUID()]);
  } catch {
    return countMessage(userId);
  }
}

// Counts one message. Returns 0 if it is allowed, or the seconds left to wait.
export function countMessage(userId, now = Date.now()) {
  const times = (recentTimes.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);

  if (times.length >= MAX_MESSAGES) {
    recentTimes.set(userId, times);
    return Math.ceil((times[0] + WINDOW_MS - now) / 1000);
  }

  times.push(now);
  recentTimes.set(userId, times);
  if (recentTimes.size > 5000) forgetQuietFans(now);
  return 0;
}

function forgetQuietFans(now) {
  for (const [userId, times] of recentTimes) {
    if (now - times.at(-1) >= WINDOW_MS) recentTimes.delete(userId);
  }
}
