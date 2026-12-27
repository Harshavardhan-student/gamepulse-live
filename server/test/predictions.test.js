import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { endsOver, isOverLocked, nextOver, pointsFor } from '../src/game/predictions.js';
import { Ball } from '../src/models/Ball.js';
import { Match } from '../src/models/Match.js';
import { Prediction } from '../src/models/Prediction.js';
import { User } from '../src/models/User.js';
import { attachHub } from '../src/realtime/hub.js';
import { settlePredictions, startPredictionScoring } from '../src/services/predictionScoring.js';
import { clearRecentBalls } from '../src/services/recentBalls.js';
import { createSimulator } from '../src/services/simulator.js';
import { createToken } from '../src/utils/token.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const MATCH_PATH = '/api/matches/demo';
const DOT = 0; // random() values that always give a dot ball...
const WICKET = 0.92; // ...or a wicket

let server;
let hub;
let simulator;
let roll; // the value the simulator's random() returns
let asha;
let ravi;

before(async () => {
  await connectDB();
  await Promise.all([Ball.init(), Prediction.init(), User.init()]);
  await ensureDemoMatch();
  server = http.createServer(createApp());
  hub = attachHub(server);
  server.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
  await Promise.all([Ball.deleteMany({}), Prediction.deleteMany({}), User.deleteMany({})]);
  clearRecentBalls();
  roll = DOT;
  simulator = createSimulator(DEMO_MATCH_ID, () => roll);
  asha = createToken(await addUser('Asha'));
  ravi = createToken(await addUser('Ravi'));
});

after(async () => {
  hub.close();
  server.close();
  await Promise.all([
    Ball.deleteMany({}), Match.deleteMany({}), Prediction.deleteMany({}), User.deleteMany({}),
  ]);
  await disconnectDb();
});

function addUser(name) {
  return User.create({ name, email: `${name}@example.com`, passwordHash: 'unused' });
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const predict = (token, innings, over, bucket) =>
  call('POST', `${MATCH_PATH}/predictions`, { token, body: { innings, over, bucket } });

const leaderboard = async () =>
  (await call('GET', `${MATCH_PATH}/leaderboard`)).body.leaderboard;

async function bowlMany(count) {
  for (let i = 0; i < count; i += 1) await simulator.bowl();
}

test('points: 10 for the right bucket, 3 beside it, 0 otherwise', () => {
  assert.equal(pointsFor('0-5', 5), 10);
  assert.equal(pointsFor('0-5', 6), 3);
  assert.equal(pointsFor('0-5', 11), 0);
  assert.equal(pointsFor('6-10', 10), 10);
  assert.equal(pointsFor('6-10', 0), 3);
  assert.equal(pointsFor('6-10', 11), 3);
  assert.equal(pointsFor('11+', 36), 10);
});

test('the next over moves on correctly, including at the innings break', () => {
  const ball = { round: 3, innings: 1, over: 4, inningsOver: false, result: null };
  assert.deepEqual(nextOver(null, 10), { round: 1, innings: 1, over: 1 });
  assert.deepEqual(nextOver(ball, 10), { round: 3, innings: 1, over: 5 });
  assert.deepEqual(nextOver({ ...ball, over: 10 }, 10), { round: 3, innings: 2, over: 1 });
  assert.deepEqual(nextOver({ ...ball, inningsOver: true }, 10), { round: 3, innings: 2, over: 1 });
  assert.equal(nextOver({ ...ball, innings: 2, over: 10 }, 10), null);

  const finished = { ...ball, innings: 2, inningsOver: true, result: 'Match tied' };
  assert.deepEqual(nextOver(finished, 10), { round: 4, innings: 1, over: 1 });
  assert.equal(isOverLocked({ innings: 1, over: 1 }, finished), false);
  assert.equal(isOverLocked({ innings: 1, over: 9 }, { ...ball, inningsOver: true }), true);
});

test('predicting needs a login and valid input', async () => {
  assert.equal((await predict(null, 1, 1, '0-5')).status, 401);
  assert.equal((await predict(asha, 3, 1, '0-5')).status, 400);
  assert.equal((await predict(asha, 1, 0, '0-5')).status, 400);
  assert.equal((await predict(asha, 1, 11, '0-5')).status, 400);
  assert.equal((await predict(asha, 1, 1.5, '0-5')).status, 400);
  assert.equal((await predict(asha, 1, 1, '7')).status, 400);
  assert.equal((await predict(asha, 1, 1, { $ne: null })).status, 400);
});

test('an over locks when its first ball is bowled', async () => {
  assert.equal((await predict(asha, 1, 1, '0-5')).status, 201);
  await bowlMany(1);
  assert.equal((await predict(ravi, 1, 1, '0-5')).status, 409);
  assert.equal((await predict(ravi, 1, 2, '0-5')).status, 201);
});

test('ten identical requests at once save only one prediction', async () => {
  const results = await Promise.all(
    Array.from({ length: 10 }, () => predict(asha, 1, 1, '0-5')),
  );
  const statuses = results.map((result) => result.status).sort();
  assert.deepEqual(statuses, [201, ...Array(9).fill(409)]);
  assert.equal(await Prediction.countDocuments(), 1);
});

test('predictions are scored after the over, not before', async () => {
  await predict(asha, 1, 1, '0-5');
  await predict(ravi, 1, 1, '6-10');

  await bowlMany(5);
  await settlePredictions(DEMO_MATCH_ID);
  assert.deepEqual((await leaderboard()).map((row) => row.points), [0, 0]);

  await bowlMany(1); // six dot balls: 0 runs
  await settlePredictions(DEMO_MATCH_ID);
  await settlePredictions(DEMO_MATCH_ID); // running it again must not add points

  const rows = await leaderboard();
  assert.deepEqual(rows.map((row) => [row.rank, row.name, row.points]), [
    [1, 'Asha', 10],
    [2, 'Ravi', 3],
  ]);
  assert.equal(rows[0].email, undefined);
});

test('overs that were never bowled are void', async () => {
  await predict(asha, 1, 2, '0-5');
  await predict(asha, 1, 9, '0-5');
  roll = WICKET;
  await bowlMany(10); // all out in the second over
  await settlePredictions(DEMO_MATCH_ID);

  const { body } = await call('GET', `${MATCH_PATH}/predictions`, { token: asha });
  const statusByOver = Object.fromEntries(body.predictions.map((p) => [p.over, p.status]));
  assert.deepEqual(statusByOver, { 2: 'scored', 9: 'void' });
  assert.deepEqual(body.nextOver, { round: 1, innings: 2, over: 1 });
});

test('a new loop of the match opens the same over again', async () => {
  await predict(asha, 1, 1, '0-5');
  roll = WICKET;
  let ball;
  do ball = await simulator.bowl(); while (!ball.result);

  const res = await predict(asha, 1, 1, '0-5');
  assert.equal(res.status, 201);
  assert.equal(res.body.prediction.round, 2);
});

test('an over that finished during a restart is still scored', async () => {
  await predict(asha, 1, 1, '0-5');
  await bowlMany(8); // nothing was listening, like a crash

  const stop = startPredictionScoring(DEMO_MATCH_ID);
  await stop();
  assert.equal((await leaderboard())[0].points, 10);
});

test('fans see the new leaderboard live after the over', async () => {
  const stop = startPredictionScoring(DEMO_MATCH_ID);
  const socket = new WebSocket(
    `ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=0`,
  );
  const update = new Promise((resolve) => {
    socket.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'leaderboard') resolve(message);
    });
  });
  await new Promise((resolve) => socket.once('open', resolve));

  await predict(asha, 1, 1, '0-5');
  let ball;
  do ball = await simulator.bowl(); while (!endsOver(ball));

  const message = await update;
  assert.equal(message.leaderboard[0].points, 10);
  assert.deepEqual(message.results, [
    { round: 1, innings: 1, over: 1, runs: 0, bucket: '0-5' },
  ]);
  socket.terminate();
  await stop();
});
