// Pure prediction rules: which overs are open, and how many points a guess gets.

export const BUCKETS = ['0-5', '6-10', '11+'];

export function bucketFor(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// 10 points for the right bucket, 3 for the one beside it, otherwise 0.
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}

// After a result, predictions are for the next loop of the match.
export function openRound(lastBall) {
  if (!lastBall) return 1;
  return lastBall.result ? lastBall.round + 1 : lastBall.round;
}

// True once the first ball of that over is bowled, or if it can no longer happen.
export function isOverLocked({ innings, over }, lastBall) {
  if (!lastBall || lastBall.result) return false;
  if (innings !== lastBall.innings) return innings < lastBall.innings;
  return over <= lastBall.over || lastBall.inningsOver;
}

// The next over to start, or null in the last over of the match.
export function nextOver(lastBall, oversPerInnings) {
  const round = openRound(lastBall);
  if (!lastBall || lastBall.result) return { round, innings: 1, over: 1 };

  const isLastOver = lastBall.inningsOver || lastBall.over === oversPerInnings;
  if (!isLastOver) return { round, innings: lastBall.innings, over: lastBall.over + 1 };
  return lastBall.innings === 1 ? { round, innings: 2, over: 1 } : null;
}

export function endsOver(ball) {
  return ball.inningsOver || (ball.legal && ball.score.overs.endsWith('.0'));
}

// True when an over is complete, or when play has moved past it.
export function isOverFinished(place, lastBall) {
  if (place.round !== lastBall.round) return place.round < lastBall.round;
  if (place.innings !== lastBall.innings) return place.innings < lastBall.innings;
  if (place.over === lastBall.over) return endsOver(lastBall);
  return place.over < lastBall.over || lastBall.inningsOver;
}
