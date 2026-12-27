import { Ball, toBallMessage } from '../models/Ball.js';
import { matchEvents } from './matchEvents.js';

const MAX_RECENT = 600; // about 25 minutes of play

// matchId -> the newest balls, in order and with no gaps
const recent = new Map();

export async function loadRecentBalls(matchId) {
  const balls = await Ball.find({ matchId }).sort({ seq: -1 }).limit(MAX_RECENT).lean();
  if (balls.length > 0) recent.set(matchId, balls.reverse().map(toBallMessage));
}

export function clearRecentBalls() {
  recent.clear();
}

export function getAllRecentBalls(matchId) {
  return recent.get(matchId) ?? [];
}

export function getNewestBall(matchId) {
  return recent.get(matchId)?.at(-1) ?? null;
}

// Every ball after `since`, or null if memory does not go back that far.
export function getRecentBallsSince(matchId, since) {
  const balls = recent.get(matchId);
  if (!balls || balls[0].seq > since + 1) return null;
  return balls.slice(since + 1 - balls[0].seq);
}

matchEvents.on('ball', (ball) => {
  const balls = recent.get(ball.matchId);
  if (balls?.at(-1).seq !== ball.seq - 1) {
    recent.set(ball.matchId, [ball]); // never keep a list with a gap
    return;
  }
  balls.push(ball);
  if (balls.length > MAX_RECENT) balls.shift();
});

// Keep a fresh AI line, whichever server it was written on.
matchEvents.on('message', (matchId, { type, seq, commentary }) => {
  if (type !== 'commentary') return;
  const ball = recent.get(matchId)?.findLast((recentBall) => recentBall.seq === seq);
  if (ball) ball.commentary = commentary;
});
