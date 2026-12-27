const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

// userId -> times of that fan's messages in the last 10 seconds
const recentTimes = new Map();

export function clearChatLimits() {
  recentTimes.clear();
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
