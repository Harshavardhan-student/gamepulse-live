import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOver as serverNextOver } from '../../server/src/game/predictions.js';
import { addBalls, ballBadge, chaseText, groupByOver, nextOver, setCommentary } from '../src/lib/match.js';

const ball = (seq, extra = {}) => ({
  seq, round: 1, innings: 1, over: 1, runs: 1, batRuns: 1, extras: null, wicket: null,
  inningsOver: false, result: null, score: { battingTeam: 'Hawks' }, ...extra,
});

test('balls are added in order, without repeats', () => {
  const balls = addBalls([ball(1), ball(2)], [ball(2), ball(3), ball(4)]);
  assert.deepEqual(balls.map((b) => b.seq), [1, 2, 3, 4]);
  assert.equal(addBalls(balls, [ball(3)]), balls); // nothing new, so no redraw
});

test('only the newest 150 balls are kept', () => {
  const many = Array.from({ length: 200 }, (_, i) => ball(i + 1));
  const balls = addBalls([], many);
  assert.equal(balls.length, 150);
  assert.equal(balls.at(-1).seq, 200);
});

test('fresh commentary replaces the line of one ball', () => {
  const balls = setCommentary([ball(1, { commentary: 'a' }), ball(2, { commentary: 'b' })], 2, 'new');
  assert.deepEqual(balls.map((b) => b.commentary), ['a', 'new']);
});

test('badges', () => {
  assert.equal(ballBadge(ball(1, { batRuns: 6 })).tone, 'six');
  assert.equal(ballBadge(ball(1, { batRuns: 0 })).label, 'No run');
  assert.equal(ballBadge(ball(1, { batRuns: 0, extras: { kind: 'wide' } })).text, 'Wd');
  assert.equal(ballBadge(ball(1, { batRuns: 0, wicket: { kind: 'lbw' } })).text, 'W');
});

test('overs are grouped newest first, and a new match starts a new group', () => {
  const overs = groupByOver([
    ball(1), ball(2, { runs: 4 }), ball(3, { over: 2 }), ball(4, { round: 2 }),
  ]);
  assert.deepEqual(overs.map((o) => [o.over, o.runs]), [[1, 1], [2, 1], [1, 5]]);
  assert.deepEqual(overs.at(-1).balls.map((b) => b.seq), [2, 1]);
});

test('the open over is the same one the server uses', () => {
  const cases = [
    null, ball(1), ball(1, { over: 9 }), ball(1, { over: 10 }), ball(1, { over: 4, inningsOver: true }),
    ball(1, { innings: 2, over: 3 }), ball(1, { innings: 2, over: 10 }),
    ball(1, { innings: 2, over: 5, inningsOver: true, result: 'Match tied' }),
  ];
  for (const lastBall of cases) {
    assert.deepEqual(nextOver(lastBall, 10), serverNextOver(lastBall, 10));
  }
});

test('the chase', () => {
  assert.equal(chaseText({ target: 67, runs: 42, overs: '5.1', wickets: 3 }, 10), 'Need 25 from 29 balls');
  assert.equal(chaseText({ target: 67, runs: 66, overs: '9.5', wickets: 3 }, 10), 'Need 1 from 1 ball');
  assert.equal(chaseText({ target: null, runs: 42, overs: '5.1' }, 10), null);
  assert.equal(chaseText({ target: 67, runs: 67, overs: '5.1', wickets: 3 }, 10), null);
});
