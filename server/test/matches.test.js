import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { Ball } from '../src/models/Ball.js';
import { Match } from '../src/models/Match.js';
import { User } from '../src/models/User.js';
import { deleteOldBalls } from '../src/services/cleanup.js';
import { clearRecentBalls, loadRecentBalls } from '../src/services/recentBalls.js';
import { createSimulator } from '../src/services/simulator.js';
import { createToken } from '../src/utils/token.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

let server;
let baseUrl;
let simulator;

before(async () => {
  await connectDB();
  await Promise.all([Ball.init(), User.init()]);
  await ensureDemoMatch();

  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await Ball.deleteMany({});
  clearRecentBalls();
  simulator = createSimulator(DEMO_MATCH_ID);
});

after(async () => {
  await Promise.all([Ball.deleteMany({}), Match.deleteMany({}), User.deleteMany({})]);
  server.close();
  await disconnectDb();
});

async function call(method, path, token) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, body: await res.json() };
}

async function bowlMany(count) {
  for (let i = 0; i < count; i += 1) await simulator.bowl();
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test('balls bowled at the same moment still get seq 1, 2, 3...', async () => {
  const balls = await Promise.all(range(1, 20).map(() => simulator.bowl()));
  assert.deepEqual(balls.map((ball) => ball.seq), range(1, 20));
});

test('since returns every later ball, in order', async () => {
  await bowlMany(10);
  const { body } = await call('GET', '/api/matches/demo/balls?since=4');
  assert.deepEqual(body.balls.map((ball) => ball.seq), range(5, 10));
  assert.equal(body.balls[0].type, 'ball');

  const all = await call('GET', '/api/matches/demo/balls');
  assert.equal(all.body.balls.length, 10);
});

test('since must be a whole number, and the match must exist', async () => {
  assert.equal((await call('GET', '/api/matches/demo/balls?since=abc')).status, 400);
  assert.equal((await call('GET', '/api/matches/demo/balls?since=-1')).status, 400);
  assert.equal((await call('GET', '/api/matches/nope/balls')).status, 404);
});

test('a restarted simulator carries on from the same score', async () => {
  await bowlMany(30);
  const before = await call('GET', '/api/matches/demo');

  simulator = createSimulator(DEMO_MATCH_ID); // a fresh one, like after a restart
  const ball = await simulator.bowl();

  assert.equal(ball.seq, 31);
  const innings = before.body.scorecard.innings[ball.innings - 1];
  assert.equal(ball.score.runs, innings.runs + ball.runs);
  assert.equal(ball.striker, innings.striker);
});

test('the match loops, and seq keeps increasing', async () => {
  let ball;
  do ball = await simulator.bowl(); while (!ball.result);

  const next = await simulator.bowl();
  assert.equal(next.seq, ball.seq + 1);
  assert.equal(next.round, 2);
  assert.equal(next.innings, 1);
  assert.equal(next.label, '0.1');
});

test('the scorecard matches the last ball', async () => {
  await bowlMany(40);
  const { body } = await call('GET', '/api/matches/demo');
  const innings = body.scorecard.innings[body.match.innings - 1];
  assert.equal(innings.runs, body.match.score.runs);
  assert.equal(innings.overs, body.match.score.overs);

  const list = await call('GET', '/api/matches');
  assert.equal(list.body.matches[0].id, 'demo');
  assert.equal(list.body.matches[0].lastSeq, 40);
});

test('only an admin can simulate a ball', async () => {
  const user = { name: 'Test', passwordHash: 'unused' };
  const fan = await User.create({ ...user, email: 'sim-fan@example.com' });
  const admin = await User.create({ ...user, email: 'sim-admin@example.com', role: 'admin' });
  const path = '/api/matches/demo/simulate';

  assert.equal((await call('POST', path)).status, 401);
  assert.equal((await call('POST', path, createToken(fan))).status, 403);

  const res = await call('POST', path, createToken(admin));
  assert.equal(res.status, 200);
  assert.equal(res.body.ball.type, 'ball');
});
test('balls from memory and from the database are identical', async () => {
  await bowlMany(12);
  const live = await call('GET', '/api/matches/demo/balls?since=3');
  clearRecentBalls();
  const stored = await call('GET', '/api/matches/demo/balls?since=3');
  await loadRecentBalls(DEMO_MATCH_ID);
  const reloaded = await call('GET', '/api/matches/demo/balls?since=3');

  assert.equal(live.body.balls.length, 9);
  assert.deepEqual(live.body, stored.body);
  assert.deepEqual(reloaded.body, stored.body);
});

test('since at or beyond the newest ball returns nothing', async () => {
  await bowlMany(3);
  assert.deepEqual((await call('GET', '/api/matches/demo/balls?since=3')).body.balls, []);
  assert.deepEqual((await call('GET', '/api/matches/demo/balls?since=99')).body.balls, []);
});

test('cleanup keeps only the newest balls', async () => {
  await bowlMany(10);
  await deleteOldBalls(DEMO_MATCH_ID, 4);
  const seqs = (await Ball.find().sort({ seq: 1 }).lean()).map((ball) => ball.seq);
  assert.deepEqual(seqs, range(7, 10));
});
